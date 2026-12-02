import {createProject,setNodeStatus,advanceCollab,updateProject,updateNode,saveBudgetLine} from '../app/campaign/core/actions.js';
import {loadCampaignData} from '../app/campaign/core/local-data.js';
import {buildSeedBoard} from '../app/campaign/core/seed.js';
import {draftStore} from './cloud-local.mjs';
import {createCloudClient,projectSummary} from './cloud-client.mjs';
import {projectName} from './cloud-format.mjs';

const boardKey = account=>'linlee-device-board:'+account;
const filesOwner = account=>'device-files:'+account;
const day = ()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
const actions={createProject,setNodeStatus,advanceCollab,updateProject,updateNode,saveBudgetLine};
export function readDeviceBoard(account){
  const stored=JSON.parse(localStorage.getItem(boardKey(account))||'null');
  const data=stored?.data??loadCampaignData({getItem:()=>null},'');
  if(!data.people.some(p=>p.id==='device-owner'))data.people.push({id:'device-owner',name:'本人（本机）',role:'本机',dept:''});
  data.meta.today=day();
  return {data,rev:stored?.rev??0,history:stored?.history??{},localPerson:stored?.localPerson};
}
export function editDeviceBoard(account,person,op,fields){
  return navigator.locks.request(boardKey(account),()=>{
    const board=readDeviceBoard(account);
    person=board.localPerson??(board.data.people.some(p=>p.id===person)?person:'device-owner');
    board.localPerson=person;
    const payload=op==='createProject'?{...fields,ownerId:fields.team_策划||fields.ownerId||person,id:'device-'+crypto.randomUUID()}:fields;
    const now=new Date().toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'});
    const result=actions[op](board.data,payload,{operatorId:person,source:'local',today:day(),now});
    const id=op==='createProject'?result.id:(result.projectId??fields.projectId);
    (board.history[id]??=[]).push({op,payload,now});
    board.rev++;
    localStorage.setItem(boardKey(account),JSON.stringify(board));
    return {...board,result,me:person};
  });
}
const related=['nodes','collabs','assets','budgetLines','logs','dailySummaries'];
/** 把预置项目并进本机看板：已有同 ID 的项目跳过，返回新加的个数 */
export function seedDeviceBoard(account,person){
  return navigator.locks.request(boardKey(account),()=>{
    const board=readDeviceBoard(account);
    const seed=buildSeedBoard(day(),board.data.people.filter(p=>p.id!=='device-owner'));
    const fresh=seed.data.projects.filter(p=>!board.data.projects.some(x=>x.id===p.id));
    const ids=new Set(fresh.map(p=>p.id));
    board.data.projects.push(...fresh);
    for(const k of related)board.data[k].push(...seed.data[k].filter(r=>ids.has(r.projectId)));
    board.data.logs.sort((a,b)=>b.at.localeCompare(a.at));
    for(const id of ids)board.history[id]=seed.history[id];
    board.localPerson??=board.data.people.some(p=>p.id===person)?person:'device-owner';
    board.rev++;
    localStorage.setItem(boardKey(account),JSON.stringify(board));
    return {...board,result:{added:fresh.length},me:board.localPerson};
  });
}
function fileError(message,status){return Object.assign(new Error(message),{status});}
export function deviceClient(account){
  const owner=filesOwner(account);
  async function load(id){
    const row=await draftStore.get(owner,id);
    if(!row)throw fileError('本机尚无这份工具稿。',404);
    return row;
  }
  return {load,info:load,list:()=>draftStore.list(owner),
    save({remoteId,revision,name,project}){
      return navigator.locks.request(owner+':'+remoteId,async()=>{
        const old=await draftStore.get(owner,remoteId);
        if((old?.revision??null)!==revision)throw fileError('本机的另一窗口已更新这份稿。',409);
        const row={owner,key:remoteId,remoteId,revision:crypto.randomUUID(),name,project,summary:projectSummary(project),updated:Date.now()};
        await draftStore.put(row);
        return row;
      });
    }
  };
}
export function blankTools(id,name){
  return {format:'linlee-workshop-project',version:1,id,briefing:{id,name,updatedAt:'',source:'',instructions:'',sourceNames:[],pages:[]}};
}
export async function shareDeviceProject(account,id){
  const board=await navigator.locks.request(boardKey(account),()=>readDeviceBoard(account));
  const item=board.data.projects.find(p=>p.id===id);
  if(!item||!board.history[id]?.length)throw Error('找不到本机项目。');
  if((await draftStore.list('device-drafts:'+account)).some(r=>r.id===id))throw Error('这个项目还有待保存的工具稿。请先在原窗口打开并保存。');
  const file=await draftStore.get(filesOwner(account),id);
  const project=file?.project??blankTools(id,item.name);
  return createCloudClient(account,fetch,true).save({remoteId:id,revision:null,name:projectName(project),project,history:board.history[id]});
}
