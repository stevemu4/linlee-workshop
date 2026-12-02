import {useEffect,useState} from 'react';
import {teamRequest} from '../lib/team-client.mjs';
import {useProjectSpace} from './ProjectSpace';

type Details={me:string|null;title:string;choices:string[];request:{ticket:string;title:string;status:string}|null};
export default function MemberBinding({account}:{account:string}){
 const {member,membershipKnown}=useProjectSpace();
 const [data,setData]=useState<Details|null>(null),[choice,setChoice]=useState(''),[title,setTitle]=useState('');
 const [editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{
  let live=true,order=0;
  async function load(){
   const seq=++order;
   try{const d=await teamRequest(account,'?view=binding');if(live&&seq===order)setData(d)}
   catch(e){if(live&&seq===order)setError((e as Error).message)}
  }
  void load();const timer=setInterval(load,15000);
  return ()=>{live=false;clearInterval(timer)};
 },[account,member,version]);
 if(!membershipKnown)return null;
 const pending=data?.request?.status==='pending';
 const value=(data?.me||choice==='custom'?title:choice).trim();
 async function submit(){
  if(busy||!data)return;
  setBusy(true);setError('');
  try{
   if(data.me)await teamRequest(account,'',{op:'renamePosition',expected:data.me,title:value});
   else if(pending)await teamRequest(account,'',{op:'withdrawBinding',ticket:data.request!.ticket});
   else await teamRequest(account,'',{op:'requestBinding',title:value});
   setEditing(false);setChoice('');setTitle('');
   setData(await teamRequest(account,'?view=binding'));window.dispatchEvent(new Event('position-updated'));
  }catch(e){setError((e as Error).message)}
  finally{setBusy(false);setVersion(v=>v+1)}
 }
 const field=<label>岗位名称 <input maxLength={32} value={title} disabled={busy} placeholder="输入岗位名称" onChange={e=>setTitle(e.target.value)}/></label>;
 return <div className="member-binding">
  {!data?<p>正在读取岗位…</p>:data.me?editing?<>{field}<button disabled={busy||!value} onClick={submit}>保存岗位名称</button> <button disabled={busy} onClick={()=>setEditing(false)}>取消</button></>:<button onClick={()=>{setEditing(true);setTitle(data.title)}}>编辑岗位名称</button>:pending?<><p role="status">已申请「{data.request!.title}」，等待管理员审核。</p><button disabled={busy} onClick={submit}>撤回申请</button></>:<>
   {data.request&&<p role="status">{data.request.status==='declined'?'上次申请未通过，可以重新申请。':'上次申请的岗位已变化，请重新选择。'}</p>}
   <label>我的岗位 <select disabled={busy} value={choice} onChange={e=>setChoice(e.target.value)}><option value="">请选择岗位</option>{data.choices.map(role=><option key={role}>{role}</option>)}<option value="custom">自定义岗位名称</option></select></label>
   {choice==='custom'&&field}
   <p>管理员审核通过后，可按岗位分工处理共享项目。</p><button disabled={busy||!value} onClick={submit}>提交岗位申请</button>
  </>}
  {error&&<p role="alert">{error} <button type="button" onClick={()=>{setError('');setVersion(n=>n+1)}}>刷新</button></p>}
 </div>;
}
