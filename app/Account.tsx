import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowUpRight,ChevronDown,UserRound} from 'lucide-react';
import {Presence} from './motion';
import {createSessionMonitor} from '../lib/session-monitor.mjs';
export type Account={id:string;name:string;nickname?:string;avatar?:string;isAdmin?:boolean};
type SessionView={status:string;user:Account|null;expiresAt:number};
export default function AccountGate({children}:{children:(user:Account)=>ReactNode}){
 const [session,setSession]=useState<SessionView>({status:'checking',user:null,expiresAt:0});
 useEffect(()=>{
  const monitor=createSessionMonitor({onChange:setSession,fetchSession:async()=>{const r=await fetch('/api/auth/session',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(r.status===401)return {user:null};if(!r.ok)throw new Error('session_unavailable');return r.json()}});
  const resume=()=>{if(document.visibilityState==='visible')void monitor.check()};
  const pageshow=(event:PageTransitionEvent)=>{if(event.persisted)void monitor.check()};
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('linleework-auth'):null;
  if(channel)channel.onmessage=event=>{if(event.data==='logout')monitor.logout()};
  const profileChanged=()=>void monitor.check({force:true});
  window.addEventListener('workshop-profile',profileChanged);
  void monitor.check();const interval=window.setInterval(resume,60000);
  window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);window.addEventListener('pageshow',pageshow);
  return()=>{window.removeEventListener('workshop-profile',profileChanged);monitor.destroy();window.clearInterval(interval);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);window.removeEventListener('pageshow',pageshow);channel?.close()};
 },[]);
 const blocked=session.status!=='valid';
 const message=session.status==='checking'?'正在验证登录…':session.status==='logged-out'?'已退出登录，请重新登录。':session.status==='expired'?'登录已过期，请重新登录。':'暂时无法验证登录，请刷新重试。';
 return <>{blocked&&<main className="account-gate"><div className={session.status==='checking'?'m-late':undefined}><span className="workshop-mark"/><h1>林里工作坊</h1><p role="status">{message}</p>{session.status!=='checking'&&<><a href="/login.html">前往账号登录</a><button onClick={()=>location.reload()}>刷新重试</button></>}</div></main>}<div hidden={blocked}>{session.user&&children(session.user)}</div></>;
}
export function AccountMenu({user,membership}:{user:Account;membership:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false);
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!open)return;
  const down=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false)};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);box.current?.querySelector<HTMLElement>('.account-trigger')?.focus()}};
  document.addEventListener('pointerdown',down);document.addEventListener('keydown',key);
  return()=>{document.removeEventListener('pointerdown',down);document.removeEventListener('keydown',key)};
 },[open]);
 async function logout(){setBusy(true);setError('');try{const r=await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error();if(typeof BroadcastChannel!=='undefined'){const c=new BroadcastChannel('linleework-auth');c.postMessage('logout');c.close()}location.replace('/login.html')}catch{setError('退出失败，请重试。');setBusy(false)}}
 // 账号、成员身份、常用链接都收在这一个菜单里：顶栏只留一个"我"
 return <div className="workshop-links account-menu" ref={box}>
  <button className="account-trigger" aria-haspopup="menu" aria-expanded={open} title={user.name} onClick={()=>setOpen(!open)}>{user.avatar?<img src={user.avatar} alt="" width="24" height="24" style={{borderRadius:'50%'}}/>:<UserRound size={15} aria-hidden="true"/>}<span className="account-label">{user.nickname||user.name}</span><ChevronDown size={12} aria-hidden="true" className="account-chev"/></button>
  <Presence show={open}><div className="account-pop" role="menu">
   <b>{user.name}</b><small>营销部 · {membership}</small>
   <a role="menuitem" href="#account" onClick={()=>setOpen(false)}>我的账号</a>
   {user.isAdmin&&<a role="menuitem" href="#admin" onClick={()=>setOpen(false)}>管理台</a>}
   <a role="menuitem" href="https://tools.auspex-ai.cn/" target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)}>轻工具站<ArrowUpRight size={14} aria-hidden="true"/></a>
   <button role="menuitem" disabled={busy} onClick={logout}>{busy?'正在退出…':'退出登录'}</button>{error&&<small role="alert">{error}</small>}
  </div></Presence>
 </div>;
}
