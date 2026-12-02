import {createAccountStore} from './account-store.mjs';
import {randomBytes,randomUUID,createHash,pbkdf2 as derive,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const pbkdf2=promisify(derive);
const COOKIE='__Host-linleework-session',LIFETIME=8*3600000;
const sha=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const digest=async(password,salt)=>(await pbkdf2(password,salt,600000,32,'sha256')).toString('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const read=(store,key)=>store.get(key,{type:'json',consistency:'strong'});
const credKey=(id,version)=>'credentials/'+id+'/'+String(version).padStart(10,'0');
export const accountStore=env=>createAccountStore(env);
export const adminIds=env=>new Set(String(env.WORKSHOP_ADMIN_IDS||'').toLowerCase().split(/[\s,]+/).filter(id=>/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)));
class AuthError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new AuthError(status,message)};
function json(value,status=200){return Response.json(value,{status,headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}})}
function cookie(name,value,seconds){return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`}
function rawSession(request){const value=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);return /^[A-Za-z0-9_-]{43}$/.test(value||'')?value:null}
function wireCookies(response){const headers=response.headers,values=headers.getSetCookie();if(values.length>1){const entries=[...headers].filter(([name])=>name!=='set-cookie');Object.defineProperty(headers,Symbol.iterator,{value:function*(){yield*entries;yield ['set-cookie',values]}})}return response}
function clearDocumentCookies(response){for(const name of ['__Host-briefing-fs-state',...Array.from({length:3},(_,i)=>'__Host-briefing-fs-session-'+i)])response.headers.append('Set-Cookie',cookie(name,'',0));return response}
function publicUser(user,env){return {id:user.id,name:user.name,...(adminIds(env).has(user.id)?{isAdmin:true}:{})}}
function requireOrigin(request,env){let expected;try{expected=new URL(env.PUBLIC_SITE_URL||'https://linleework.auspex-ai.cn').origin}catch{fail(503,'账号服务配置不可用。')}if(request.headers.get('origin')!==expected||!request.headers.get('content-type')?.startsWith('application/json'))fail(403,'请从工作坊页面提交操作。')}
async function body(request,max=8192){
 if(Number(request.headers.get('content-length'))>max)fail(413,'提交内容过长。');
 let bytes;
 if(Buffer.isBuffer(request._rawBodyBuffer)){bytes=request._rawBodyBuffer;if(bytes.length>max)fail(413,'提交内容过长。')}
 else{const reader=request.body?.getReader?.();if(!reader)fail(400,'请填写账号信息。');const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail(413,'提交内容过长。')}chunks.push(value)}bytes=Buffer.concat(chunks)}
 let value;try{value=JSON.parse(bytes.toString('utf8'))}catch{fail(400,'提交格式不正确。')}if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'提交格式不正确。');return value;
}
const normalizeName=value=>typeof value==='string'?value.trim().toLowerCase():'';
function validateName(name){if(!name)fail(400,'请输入账号。')}
function validatePassword(password){if(typeof password!=='string'||password.length<8||password.length>128||!password.trim())fail(400,'密码需 8–128 位，不能全部为空格。')}
async function latestCredentials(store,id){const {blobs}=await store.list({prefix:'credentials/'+id+'/',consistency:'strong'});const keys=blobs.map(b=>b.key).filter(k=>/^\d{10}$/.test(k.split('/').at(-1))).sort();if(!keys.length)throw new Error('missing_credentials');const record=await read(store,keys.at(-1));if(!record||!Number.isInteger(record.version))throw new Error('invalid_credentials');return record}
export async function accountSession(request,{store,now=Date.now,env}={}){
 const raw=rawSession(request);if(!raw)return null;store||=accountStore(env);const key='sessions/'+sha(raw),session=await read(store,key);
 if(!session||!Number.isInteger(session.version)||session.version<1||!Number.isFinite(session.expiresAt)||session.expiresAt<=now())return null;
 const [user,credential,next]=await Promise.all([read(store,'users/'+session.accountKey),read(store,credKey(session.userId,session.version)),read(store,credKey(session.userId,session.version+1))]);
 if(!user||user.id!==session.userId||user.disabled||user.accessEpoch!==session.accessEpoch||!credential||next)return null;
 return {user,credential,sessionKey:key,expiresAt:session.expiresAt};
}
export function requireWorkshop(handler){return async context=>{try{const current=await accountSession(context.request,{env:context.env});if(!current)return json({error:'请先登录林里工作坊。',login:'/login.html'},401);return await handler({...context,account:current.user})}catch{return json({error:'账号验证暂时不可用，请稍后重试。'},503)}}}
export function createAccountHandler({getStore=accountStore,now=Date.now,rateLimit=true}={}){
 async function reserve(store,name,max=10,window=900000){if(!rateLimit)return;if(store.reserve){if(await store.reserve('limits/'+Math.floor(now()/window)+'/'+sha(name),max,now()+window*2))return;fail(429,'尝试次数较多，请稍后再试。')}const prefix='limits/'+Math.floor(now()/window)+'/'+sha(name)+'/';for(let i=0;i<max;i++){try{await store.setJSON(prefix+i,{at:now()},{onlyIfNew:true,cacheControl:'no-store'});return}catch(e){if(e.code!=='PRECONDITION_FAILED')throw e}}fail(429,'尝试次数较多，请稍后再试。')}
 async function newCredential(password,recoveryCode,version){const salt=randomBytes(16).toString('hex');return {version,salt,passwordHash:await digest(password,salt),recoveryHash:sha(recoveryCode),createdAt:now(),algorithm:'pbkdf2-sha256',iterations:600000}}
 async function issue(store,user,credential,env,extra={},status=200){
  // A concurrent password change must win over a login based on the old password.
  if(await read(store,credKey(user.id,credential.version+1)))fail(409,'账号信息刚有更新，请重新登录。');
  const raw=token(),expiresAt=now()+LIFETIME;await store.setJSON('sessions/'+sha(raw),{userId:user.id,accountKey:sha(user.name),version:credential.version,expiresAt,accessEpoch:user.accessEpoch},{onlyIfNew:true,cacheControl:'no-store'});
  const response=json({user:publicUser(user,env),expiresAt,...extra},status);response.headers.append('Set-Cookie',cookie(COOKIE,raw,LIFETIME/1000));return wireCookies(clearDocumentCookies(response));
 }
 return async function(context,action){const {request,env={}}=context;
  try{
   if(action==='session'){
    if(request.method!=='GET')fail(405,'请使用 GET 请求。');
    // A missing cookie is an ordinary signed-out state, not a storage outage.
    const current=rawSession(request)?await accountSession(request,{store:getStore(env),now}):null;
    const profile=current?await read(getStore(env),'profiles/'+current.user.id):null;
    return json({configured:true,user:current?{...publicUser(current.user,env),...(profile?{nickname:profile.nickname,avatar:profile.avatar}:{})}:null,expiresAt:current?.expiresAt||null,method:'password'});
   }
   if(action==='profile'){
    const store=getStore(env),current=await accountSession(request,{store,now});
    if(!current)fail(401,'请先登录。');
    if(request.headers.get('X-Workshop-Account')!==current.user.id)fail(409,'登录账号已变化，请刷新页面。');
    const key='profiles/'+current.user.id;
    if(request.method==='GET'){
     const days=Number(new URL(request.url).searchParams.get('days')||30);
     if(![1,7,30,90].includes(days))fail(400,'统计周期无效。');
     const day=t=>new Date(t+8*3600000).toISOString().slice(0,10),at=now();
     const usage=await store.adminUsage({from:day(at-(days-1)*86400000),to:day(at+86400000),accountId:current.user.id,tool:'',offset:0});
     return json({series:usage.series});
    }
    if(request.method!=='POST')fail(405,'请求方式不支持。');
    requireOrigin(request,env);
    const input=await body(request,24576);
    if(typeof input.nickname!=='string'||Array.from(input.nickname.trim()).length>32||/[\u0000-\u001f\u007f]/.test(input.nickname))fail(400,'昵称最多 32 个字，不能包含控制字符。');
    const avatar=input.avatar;
    if(avatar!==''){
     if(typeof avatar!=='string'||avatar.length>22000||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(avatar))fail(400,'请重新选择头像。');
     const data=Buffer.from(avatar.slice(23),'base64');
     if(data.length<4||data.readUInt16BE(0)!==0xffd8||data.readUInt16BE(data.length-2)!==0xffd9)fail(400,'头像格式不正确。');
    }
    const profile={nickname:input.nickname.trim(),avatar};
    await store.setJSON(key,profile);return json(profile);
   }
   if(request.method!=='POST')fail(405,'请使用 POST 请求。');requireOrigin(request,env);
   if(action==='logout'){
    const raw=rawSession(request);if(raw)await getStore(env).delete('sessions/'+sha(raw));
    const response=json({user:null});response.headers.append('Set-Cookie',cookie(COOKIE,'',0));return wireCookies(clearDocumentCookies(response));
   }
   if(!['register','login','recover','password'].includes(action))fail(404,'接口不存在。');
   const input=await body(request),store=getStore(env);
   const name=normalizeName(input.name);validateName(name);validatePassword(input.password);
   await reserve(store,'ip:'+String(context.clientIp||'unknown'),40);await reserve(store,'account:'+name);
   const accountKey=sha(name),user=await read(store,'users/'+accountKey);
   if(action==='register'){
    await reserve(store,'registrations',40,3600000);
    if(user)fail(409,'这个账号已被注册，请直接登录或换一个账号。');
    const recoveryCode=token(),record={id:randomUUID(),name,createdAt:now()},credential=await newCredential(input.password,recoveryCode,1);
    await store.setJSON(credKey(record.id,1),credential,{onlyIfNew:true,cacheControl:'no-store'});
    try{await store.setJSON('users/'+accountKey,record,{onlyIfNew:true,cacheControl:'no-store'})}catch(e){if(e.code==='PRECONDITION_FAILED')fail(409,'这个账号已被注册，请直接登录或换一个账号。');throw e}
    return await issue(store,record,credential,env,{recoveryCode},201);
   }
   const credential=user?await latestCredentials(store,user.id):null;
   if(action==='login'){
    const actual=await digest(input.password,credential?.salt||'0'.repeat(32));
    if(!user||user.disabled||!equal(actual,credential.passwordHash))fail(401,'账号或密码不正确。');
    return await issue(store,user,credential,env);
   }
   if(action==='recover'){
    const code=typeof input.recoveryCode==='string'?input.recoveryCode.trim():'';
    if(!user||user.disabled||!equal(sha(code),credential.recoveryHash))fail(401,'账号或恢复码不正确。');
   }else{
    const current=await accountSession(request,{store,now});if(!current||current.user.id!==user?.id)fail(401,'请重新登录后修改密码。');
    validatePassword(input.currentPassword);if(!equal(await digest(input.currentPassword,credential.salt),credential.passwordHash))fail(401,'当前密码不正确。');
   }
   const recoveryCode=token(),next=await newCredential(input.password,recoveryCode,credential.version+1);
   // Append-only credential versions make concurrent changes atomic. The next
   // version immediately revokes every session tied to the previous password.
   try{await store.setJSON(credKey(user.id,next.version),next,{onlyIfNew:true,cacheControl:'no-store'})}catch(e){if(e.code==='PRECONDITION_FAILED')fail(409,'账号信息刚有更新，请重新登录后再试。');throw e}
   return await issue(store,user,next,env,{recoveryCode});
  }catch(e){if(e instanceof AuthError)return json({error:e.message},e.status);return json({error:'账号服务暂时不可用，请稍后重试。'},503)}
 };
}
const handler=createAccountHandler();
export const accountEndpoint=action=>context=>handler(context,action);
