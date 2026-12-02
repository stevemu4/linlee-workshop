import {useCallback,useEffect,useState} from 'react';
import type {Account} from './Account';
import {teamRequest} from '../lib/team-client.mjs';
import CloudProjects from './CloudProjects';
export default function TeamGate({user}:{user:Account}){
 const [member,setMember]=useState<string|null>(null);
 const [positionTitle,setPositionTitle]=useState('');
 const [membershipKnown,setMembershipKnown]=useState(false);
 const [allowed,setAllowed]=useState(false),[checked,setChecked]=useState(false);
 const check=useCallback(async()=>{
  const access=await teamRequest(user.id,'?view=access');
  return access;
 },[user.id]);
 useEffect(()=>{
  let live=true,order=0;
  async function refresh(){
   const run=++order;
   try{const ok=await check();if(live&&run===order){setMembershipKnown(true);setAllowed(Boolean(ok.me||ok.isAdmin));setMember(ok.me||null);setPositionTitle(ok.positionTitle||'');setChecked(true);}}
   catch(e){if(live&&run===order){setMembershipKnown(false);setAllowed(false);setMember(null);setChecked(true);}}
  }
  void refresh();const timer=setInterval(refresh,15000);
  window.addEventListener('focus',refresh);window.addEventListener('position-updated',refresh);
  return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('position-updated',refresh);};
 },[check]);
 if(checked)return <CloudProjects key={user.id} user={user} member={member} positionTitle={positionTitle} membershipKnown={membershipKnown} canReadTeam={allowed}/>;
 // 权限一般瞬间就验完：验证中的提示延迟出现，正常进入时不会闪一下
 return <main className="account-gate"><p className="m-late" role="status">正在打开工作坊…</p></main>;
}
