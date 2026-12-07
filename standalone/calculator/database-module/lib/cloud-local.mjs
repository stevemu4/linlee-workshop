import {openStore} from './storage.mjs';
import {copyProjectId,projectName,projectTools,validId,verifyProject} from './cloud-format.mjs';
export const CALC_KEY='linlee-projects-v3', TOOL_KEY='linlee-target-tool-v1', COPY_PREFIX='linleework-copydesk-preview-v1:';
export const draftKey=id=>COPY_PREFIX+encodeURIComponent(id);
const readJSON=key=>JSON.parse(localStorage.getItem(key)||'null');
const copyId=id=>typeof id==='string' && (id.startsWith('project:') || id.startsWith('copydesk:'));
const blank=id=>({format:'linlee-workshop-project',version:1,id});

export async function localCatalog() {
  const rows=new Map();
  function add(id,kind,name) {
    if(!validId(id)) return;
    const row=rows.get(id)||{id,name:name||'未命名项目',tools:[]};
    row.tools.push(kind); rows.set(id,row);
  }
  for(const project of readJSON(CALC_KEY)?.projects||[]) add(project.id,'calculator',project.target?.name||project.name);
  const db=await openStore();
  try{
    await new Promise((resolve,reject)=>{
      const req=db.transaction('projects').objectStore('projects').openCursor();
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const cursor=req.result;if(!cursor){resolve();return;}const p=cursor.value;add(p.id,'briefing',p.name);cursor.continue();};
    });
  }finally{db.close();}
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(!key?.startsWith(COPY_PREFIX)) continue;
    const p=readJSON(key);
    if(p && copyId(p.id) && key===draftKey(p.id)) add(copyProjectId(p),'copydesk',p.name);
  }
  return [...rows.values()];
}

// The local calculator library is shared by all projects. Carry the references used by this one.
function calculatorData(project,global) {
  const records=(global.records||[]).filter(r=>r.projectId===project.id);
  const references=new Set();
  function visit(value) {
    if(typeof value==='string'){references.add(value); if(value.includes('::')) references.add(value.split('::')[0]);}
    else if(value && typeof value==='object'){for(const [key,v] of Object.entries(value)){references.add(key);visit(v);}}
  }
  visit(project.target);visit(project.materials);visit(records);
  const filterMap=obj=>Object.fromEntries(Object.entries(obj||{}).filter(([key])=>references.has(key)||references.has(key.split('::')[0])));
  const used=row=>references.has(row.name+'|'+row.launch);
  const library={records,custom:(global.custom||[]).filter(used),overrides:filterMap(global.overrides),marks:filterMap(global.marks),marksOk:filterMap(global.marksOk)};
  if(global.imported) library.imported={...global.imported,projects:global.imported.projects.filter(used),partial:true};
  return library;
}

export async function readLocalProject(id) {
  const project=blank(id), calc=(readJSON(CALC_KEY)?.projects||[]).find(p=>p.id===id);
  if(calc){project.calculator=calc;project.calculatorData=calculatorData(calc,readJSON(TOOL_KEY)||{});}
  const db=await openStore();
  try {
    const value=await new Promise((resolve,reject)=>{const req=db.transaction('projects').objectStore('projects').get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    if(value) project.briefing=value;
  } finally {db.close();}
  for(const key of [draftKey('project:'+id),draftKey(id)]){
    const draft=readJSON(key);
    if(draft && copyId(draft.id) && copyProjectId(draft)===id){project.copydesk=draft;break;}
  }
  return verifyProject(project);
}

function openDrafts() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('linleework-cloud-drafts-v1',1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('data',{keyPath:['owner','key']});
      req.result.createObjectStore('list',{keyPath:['owner','key']}).createIndex('owner','owner');
    };
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function withDrafts(mode,action) {
  const db=await openDrafts();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['data','list'],mode);
      const request=action(tx.objectStore('data'),tx.objectStore('list'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=tx.onerror=()=>reject(new Error('浏览器未能保存待同步草稿，请检查本机空间。'));
    });
  } finally {db.close();}
}
export const draftStore={
  list:owner=>withDrafts('readonly',(_,list)=>list.index('owner').getAll(owner)),
  get:(owner,key)=>withDrafts('readonly',data=>data.get([owner,key])),
  put(record){return withDrafts('readwrite',(data,list)=>{data.put(record);return list.put({owner:record.owner,key:record.key,id:record.remoteId,name:record.name||projectName(record.project),tools:projectTools(record.project),...(record.summary?{summary:record.summary,revision:record.revision,updated:record.updated}:{})});});},
  removeIfCurrent(owner,key,stamp){return withDrafts('readwrite',(data,list)=>{
    const req=data.get([owner,key]);req.onsuccess=()=>{if(req.result && req.result.stamp===stamp){data.delete([owner,key]);list.delete([owner,key]);}};return req;
  });},
  remove(owner,key){return withDrafts('readwrite',(data,list)=>{data.delete([owner,key]);return list.delete([owner,key]);});}
};
