import {teamRequest} from './team-client.mjs';
import {localCatalog,readLocalProject,draftStore} from './cloud-local.mjs';
import {createCloudClient} from './cloud-client.mjs';
import {projectName} from './cloud-format.mjs';
import {loadCampaignData} from '../app/campaign/core/local-data.js';
const collections=['nodes','collabs','assets','budgetLines','logs','dailySummaries'];
function oldBoard(){
 const key='linlee.campaign.demo.v04';
 return loadCampaignData({getItem:()=>localStorage.getItem(key),setItem:()=>{}},key);
}
export async function legacyChoices(account,includeBoard){
 const [files,personal,drafts]=await Promise.all([localCatalog(),createCloudClient(account).list(),draftStore.list(account)]);
 const choices=[];
 for(const [kind,label,rows] of [['board','旧看板',includeBoard?oldBoard().projects:[]],['local','旧浏览器工具稿',files],['personal','个人云稿',personal],['draft','旧草稿',drafts]]){
   for(const row of rows)choices.push({kind,id:kind==='draft'?row.key:row.id,name:row.name,label});
 }
 return choices;
}
export async function migrateSelected(account,choice){
 const shared=createCloudClient(account,fetch,true);
 if(choice.kind==='board'){
   const board=oldBoard(),project=board.projects.find(p=>p.id===choice.id);
   if(!project)throw Error('旧看板已变化，请重新选择。');
   const related=Object.fromEntries(collections.map(k=>[k,board[k].filter(r=>r.projectId===project.id)]));
   await teamRequest(account,'',{op:'import',project,related});
   return;
 }
 async function copy(project,id,name){
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(project)))),n=>n.toString(16).padStart(2,'0')).join('');
  const key='linleework-team-import:'+account+':'+id+':'+digest;
  if(localStorage.getItem(key))return;
  try{await shared.save({project,remoteId:id,revision:null,name});}
  catch(e){
   if(e.status!==409)throw e;
   await shared.save({project,remoteId:'import-'+digest,revision:null,name:name+'（迁入副本）'});
  }
  localStorage.setItem(key,'1');
 }
 if(choice.kind==='personal'){
   const item=await createCloudClient(account).load(choice.id);
   await copy(item.project,choice.id,item.name);
 }else if(choice.kind==='local'){
   const project=await readLocalProject(choice.id);
   await copy(project,choice.id,projectName(project));
 }else if(choice.kind==='draft'){
   const draft=await draftStore.get(account,choice.id);
   if(!draft)throw Error('这份草稿已变化，请重新选择。');
   await copy(draft.project,draft.remoteId,draft.name||projectName(draft.project));
 }
}
