import { useSyncExternalStore } from 'react';
import {readDeviceBoard,editDeviceBoard,seedDeviceBoard} from '../../lib/device-projects.mjs';
import { buildSeedBoard } from './core/seed.js';
import type {Space} from '../ProjectSpace';
import { teamRequest } from '../../lib/team-client.mjs';
import type { Data, Person } from './types';
import { attachProjectEditGrant } from './core/actions.js';
import { markBacklog } from './core/metrics.js';

export interface Account { id:string; name:string; isAdmin?:boolean }
type State = {data:Data|null; me:Person|null; error:string; rev:number; account:Account|null};
let state:State={data:null,me:null,error:'',rev:-1,account:null};
let currentSpace:Space='team';
let generation=0;
let refreshOrder=0;
const listeners=new Set<()=>void>();
function set(patch:Partial<State>){state={...state,...patch};listeners.forEach(fn=>fn())}
function accept(value:{data:Data;rev:number;me?:string|null;projectEditUntil?:number},token:number){
 if(token!==generation||value.rev<state.rev)return;
 const id=value.me===undefined?state.me?.id:value.me;
 attachProjectEditGrant(value.data, id, value.projectEditUntil);
 markBacklog(value.data);
 set({data:value.data,rev:value.rev,error:'',me:value.data.people.find(p=>p.id===id)||null});
}
export function start(account:Account,space:Space,member:string|null){
 currentSpace=space;
 if(state.account?.id!==account.id){generation++;set({account,rev:-1,data:null,me:null,error:''});}
 const token=generation;
 const refresh=async()=>{
  const order=++refreshOrder;
  try{const local=space==='device'?readDeviceBoard(account.id):null;
    const value=local?{...local,me:local.localPerson??(local.data.people.some((p:Person)=>p.id===member)?member:'device-owner')}:await teamRequest(account.id);if(order===refreshOrder)accept(value,token);}
  catch(e){if(token===generation&&order===refreshOrder)set({data:null,me:null,rev:-1,error:(e as Error).message});}
 };
 void refresh();
 const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},15000);
 window.addEventListener('focus',refresh);
 if(space==='device')window.addEventListener('storage',refresh);
 return ()=>{generation++;window.removeEventListener('storage',refresh);clearInterval(timer);window.removeEventListener('focus',refresh);set({data:null,me:null,rev:-1,account:null,error:''});};
}
type ActionName='setNodeStatus'|'createProject'|'advanceCollab'|'updateProject'|'updateNode'|'saveBudgetLine';
async function run<T=unknown>(op:ActionName,payload:Record<string,unknown>,space=currentSpace):Promise<T>{
 const account=state.account,token=generation;
 if(!account||(!state.me && space==='team'))throw Error('请管理员先为账号绑定营销部成员。');
 if(space==='device'){
   const result=await editDeviceBoard(account.id,state.me?.id,op,payload);
   if(currentSpace===space)accept(result,token);
   return result.result;
 }
 const rev=currentSpace===space?state.rev:(await teamRequest(account.id)).rev;
 const command={op,payload,rev,requestId:crypto.randomUUID()};
 try{
  let result;
  try{result=await teamRequest(account.id,'',command);}
  catch(e){if(!(e instanceof TypeError)&&!(e instanceof DOMException&&e.name==='TimeoutError'))throw e;result=await teamRequest(account.id,'',command);}
  if(currentSpace===space)accept(result,token);return result.result;
 }catch(e){
  if((e as {status?:number}).status===409 && currentSpace===space)accept(await teamRequest(account.id),token);
  throw e;
 }
}
export const api = {
  setNodeStatus: (p: { nodeId: string; status?: string; note?: string; blockedReason?: string; addReviewRound?: boolean }) => run('setNodeStatus', p),
  createProject: (form: Record<string, string>,space:Space) => run<{ id: string }>('createProject', form,space),
  advanceCollab: (p: { collabId: string; action: string; result?: string }) => run('advanceCollab', p),
  updateProject: (p: Record<string, string | boolean> & { projectId: string }) => run('updateProject', p),
  updateNode: (p: { nodeId: string; dueDate?: string; ownerId?: string; name?: string }) => run('updateNode', p),
  saveBudgetLine: (p: { projectId: string; lineId?: string; category?: string; item?: string; budget?: number; committed?: number; paid?: number; separateApproval?: boolean; remove?: boolean }) => run('saveBudgetLine', p),
};

/** 载入预置项目（2026 已上线 + 2027 H1）。本机直接并入；营销部共享需要管理员，逐个项目导入，已有的跳过。 */
export async function loadSeed(space: Space): Promise<number> {
  const account = state.account, token = generation;
  if (!account || !state.data) throw Error('看板还没加载好。');
  if (space === 'device') {
    const r = await seedDeviceBoard(account.id, state.me?.id) as { data: Data; rev: number; me: string; result: { added: number } };
    accept(r, token);
    return r.result.added;
  }
  const seed = buildSeedBoard(state.data.meta.today, state.data.people);
  const keys = ['nodes', 'collabs', 'assets', 'budgetLines', 'logs', 'dailySummaries'] as const;
  let added = 0;
  for (const project of seed.data.projects) {
    if (state.data?.projects.some((p) => p.id === project.id)) continue;
    const related = Object.fromEntries(keys.map((k) => [k, (seed.data[k] as Array<{ projectId?: string }>).filter((r) => r.projectId === project.id)]));
    try { await teamRequest(account.id, '', { op: 'import', project, related }); added++; }
    catch (e) { if ((e as { status?: number }).status === 403) throw Error('营销部共享看板需要管理员载入。'); if ((e as { status?: number }).status !== 409) throw e; }
  }
  accept(await teamRequest(account.id), token);
  return added;
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useCampaign = () => useSyncExternalStore(subscribe, () => state);
/** 不订阅、只读一下当前状态（比如点按钮那一刻要知道是哪个项目） */
export const peek = () => state;

// 查询小工具
export const q = (data: Data) => ({
  person: (id?: string | null) => data.people.find((u) => u.id === id),
  name: (id?: string | null) => data.people.find((u) => u.id === id)?.name || '未指定',
  project: (id?: string) => data.projects.find((p) => p.id === id),
  nodesOf: (pid: string) => data.nodes.filter((n) => n.projectId === pid),
  budgetOf: (pid: string) => data.budgetLines.filter((l) => l.projectId === pid),
  assetsOf: (pid: string) => data.assets.filter((a) => a.projectId === pid),
  collabsOf: (pid: string) => data.collabs.filter((c) => c.projectId === pid),
});
