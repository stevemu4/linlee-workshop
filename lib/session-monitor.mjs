// UI session state only. Every protected server endpoint still verifies its cookie.
export function createSessionMonitor({fetchSession,onChange,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,minInterval=30000}){
 let state={status:'checking',user:null,expiresAt:0},lastAttempt=-Infinity,pending=null,expiryTimer=null,generation=0,stopped=false,loggedOut=false;
 const publish=patch=>{state={...state,...patch};if(!stopped)onChange(state)};
 function expireIfDue(){if(state.status==='valid'&&now()>=state.expiresAt){publish({status:'expired'});return true}return false}
 function scheduleExpiry(){if(expiryTimer!==null)clearTimer(expiryTimer);expiryTimer=setTimer(()=>{expiryTimer=null;if(!expireIfDue()&&state.status==='valid')scheduleExpiry()},Math.max(0,state.expiresAt-now()))}
 function check({force=false}={}){
  if(stopped||loggedOut)return Promise.resolve();
  expireIfDue();
  if(pending)return pending;
  if(!force&&now()-lastAttempt<minInterval)return Promise.resolve();
  lastAttempt=now();const version=generation;
  // Retain the current valid UI while revalidating, including temporary network errors.
  if(!state.user)publish({status:'checking'});
  const task=Promise.resolve().then(fetchSession).then(data=>{
   if(stopped||version!==generation)return;
   if(data?.user===null){if(expiryTimer!==null)clearTimer(expiryTimer);publish({status:'expired',expiresAt:0});return}
   if(typeof data?.user?.id!=='string'||!data.user.id||typeof data.user.name!=='string'||!Number.isFinite(data.expiresAt))throw new Error('invalid_session_response');
   if(data.expiresAt<=now()){publish({status:'expired',expiresAt:0});return}
   publish({status:'valid',user:data.user,expiresAt:data.expiresAt});scheduleExpiry();
  }).catch(()=>{
   if(stopped||version!==generation)return;
   if(state.user&&state.expiresAt>now()&&state.status==='valid')return;
   publish({status:state.user?'expired':'unavailable'});
  }).finally(()=>{if(pending===task)pending=null});
  pending=task;return task;
 }
 function logout(){if(stopped)return;loggedOut=true;generation++;pending=null;if(expiryTimer!==null)clearTimer(expiryTimer);publish({status:'logged-out',expiresAt:0})}
 function destroy(){stopped=true;generation++;if(expiryTimer!==null)clearTimer(expiryTimer)}
 return {check,logout,destroy,getState:()=>state};
}
