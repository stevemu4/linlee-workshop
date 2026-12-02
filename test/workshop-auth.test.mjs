import {onRequest as copydesk} from '../cloud-functions/api/copydesk/generate.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAccountHandler,accountSession} from '../lib/account-auth.mjs';
import {onRequest as generate} from '../cloud-functions/api/generate.js';
import {onRequest as document} from '../cloud-functions/api/feishu/document.js';
import {onRequest as media} from '../cloud-functions/api/feishu/media.js';
import {onRequest as documentLogin} from '../cloud-functions/api/feishu/login.js';
import {onRequest as callback} from '../cloud-functions/api/feishu/callback.js';
const origin='https://linleework.auspex-ai.cn',env={PUBLIC_SITE_URL:origin};
const sha=x=>createHash('sha256').update(x).digest('hex');
function memoryStore(){const records=new Map();return {records,async get(k,options){assert.equal(options.consistency,'strong');return structuredClone(records.get(k)??null)},async setJSON(k,v,options={}){if(options.onlyIfNew&&records.has(k))throw Object.assign(new Error('conflict'),{code:'PRECONDITION_FAILED'});records.set(k,structuredClone(v))},async list({prefix,consistency}){assert.equal(consistency,'strong');return {blobs:[...records.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}},async delete(k){records.delete(k)}}}
const cookie=r=>r.headers.getSetCookie().find(c=>c.startsWith('__Host-linleework-session='))?.split(';')[0]||'';
const ctx=(action,data={},cookies='',originHeader=origin,method='POST')=>({request:new Request(origin+'/api/auth/'+action,{method,headers:{'content-type':'application/json',origin:originHeader,cookie:cookies},...(method==='GET'?{}:{body:JSON.stringify(data)})}),env,clientIp:'test-ip'});
function setup(extra={}){const store=memoryStore();let time=100000;const handler=createAccountHandler({getStore:()=>store,now:()=>time,rateLimit:false,...extra});return {store,handler,advance:ms=>{time+=ms},now:()=>time}}
const input={name:'alice_01',password:'correct-pass-2026'};
async function register(h,name=input.name){const response=await h.handler(ctx('register',{...input,name}),'register');assert.equal(response.status,201);return {response,data:await response.json(),cookie:cookie(response)}}
test('registration persists only salted password hash, issues protected cookie and returns one recovery code',async()=>{
 const h=setup(),r=await register(h);assert.equal(r.data.user.name,input.name);assert.match(r.data.recoveryCode,/^[\w-]{43}$/);assert.match(r.response.headers.getSetCookie()[0],/HttpOnly; Secure; SameSite=Lax/);assert(Array.isArray(Object.fromEntries(r.response.headers)['set-cookie']));assert.equal(r.response.headers.getSetCookie().length,5);
 const data=JSON.stringify([...h.store.records]);assert(!data.includes(input.password));assert(!data.includes(r.data.recoveryCode));assert(!data.includes(r.cookie.split('=')[1]));assert.match(data,/pbkdf2-sha256/);
 const session=await accountSession(ctx('session',{},r.cookie,'', 'GET').request,{store:h.store,now:h.now});assert.equal(session.user.id,r.data.user.id);
 const response=await h.handler(ctx('session',{},r.cookie,origin,'GET'),'session'),status=await response.json();assert.equal(status.method,'password');assert.equal(status.user.name,input.name);assert(!JSON.stringify(status).includes('Hash'));
});
test('case-insensitive duplicate registration and racing registrations never overwrite an account',async()=>{
 const h=setup();const results=await Promise.all([h.handler(ctx('register',input),'register'),h.handler(ctx('register',{...input,name:' ALICE_01 '}),'register')]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.equal([...h.store.records.keys()].filter(k=>k.startsWith('users/')).length,1);
 assert.equal((await h.handler(ctx('register',input),'register')).status,409);
});
test('password login works after a fresh handler and rejects wrong passwords, unknown users and disabled accounts',async()=>{
 const h=setup(),r=await register(h);const handler=createAccountHandler({getStore:()=>h.store,now:h.now,rateLimit:false});
 assert.equal((await handler(ctx('login',{...input,name:'ALICE_01'}),'login')).status,200);
 for(const body of [{...input,password:'wrong-password'}, {...input,name:'unknown_name'}])assert.equal((await handler(ctx('login',body),'login')).status,401);
 h.store.records.get('users/'+sha(input.name)).disabled=true;assert.equal((await handler(ctx('login',input),'login')).status,401);assert.equal(await accountSession(ctx('session',{},r.cookie).request,{store:h.store,now:h.now}),null);
});
test('logout deletes the server session and clears document cookies; copied cookie and expired tokens are refused',async()=>{
 const h=setup(),r=await register(h);assert.equal((await h.handler(ctx('logout',{},r.cookie),'logout')).status,200);assert.equal(await accountSession(ctx('session',{},r.cookie).request,{store:h.store,now:h.now}),null);
 const logged=await h.handler(ctx('login',input),'login');h.advance(8*3600000+1);assert.equal(await accountSession(ctx('session',{},cookie(logged)).request,{store:h.store,now:h.now}),null);
 assert.equal(await accountSession(ctx('session',{},'__Host-linleework-session=legacy-encrypted-feishu-cookie').request,{store:h.store}),null);
});
test('recovery replaces password and recovery code, revokes old sessions, and cannot be reused',async()=>{
 const h=setup(),r=await register(h),newPassword='new-passphrase-2026';
 assert.equal((await h.handler(ctx('recover',{...input,recoveryCode:'wrong-code'}),'recover')).status,401);
 const reset=await h.handler(ctx('recover',{name:input.name,password:newPassword,recoveryCode:r.data.recoveryCode}),'recover');assert.equal(reset.status,200);const next=await reset.json();assert.notEqual(next.recoveryCode,r.data.recoveryCode);
 assert.equal(await accountSession(ctx('session',{},r.cookie).request,{store:h.store,now:h.now}),null);
 assert.equal((await h.handler(ctx('login',input),'login')).status,401);assert.equal((await h.handler(ctx('login',{name:input.name,password:newPassword}),'login')).status,200);
 assert.equal((await h.handler(ctx('recover',{...input,recoveryCode:r.data.recoveryCode}),'recover')).status,401);
});
test('password change requires the current session and current password; parallel resets have only one winner',async()=>{
 const h=setup(),r=await register(h),change={...input,password:'new-password-2026',currentPassword:input.password};
 assert.equal((await h.handler(ctx('password',change),'password')).status,401);assert.equal((await h.handler(ctx('password',{...change,currentPassword:'wrong-password'},r.cookie),'password')).status,401);
 const changed=await h.handler(ctx('password',change,r.cookie),'password');assert.equal(changed.status,200);const data=await changed.json();assert.equal(await accountSession(ctx('session',{},r.cookie).request,{store:h.store,now:h.now}),null);
 const resetData={...input,recoveryCode:data.recoveryCode};const results=await Promise.all([h.handler(ctx('recover',resetData),'recover'),h.handler(ctx('recover',resetData),'recover')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
});
test('public handlers reject CSRF, invalid names, weak/oversized bodies and wrong methods',async()=>{
 const h=setup();for(const action of ['login','register','recover','password','logout']){assert.equal((await h.handler(ctx(action,input,'','https://evil.example'),action)).status,403);assert.equal((await h.handler(ctx(action,{},'',origin,'GET'),action)).status,405)}
 for(const v of [{...input,name:''}, {...input,name:'   '}, {...input,name:null}, {...input,name:123}, {...input,password:'short'}, {...input,password:' '.repeat(8)}])assert.equal((await h.handler(ctx('register',v),'register')).status,400);
 assert.equal((await h.handler(ctx('register',{...input,password:'x'.repeat(9000)}),'register')).status,413);
 const noOrigin=ctx('login',input);noOrigin.request.headers.delete('origin');assert.equal((await h.handler(noOrigin,'login')).status,403);
});
test('rate limits survive separate handler instances and storage outages fail closed',async()=>{
 const h=setup({rateLimit:true});for(let i=0;i<10;i++)assert.equal((await h.handler(ctx('recover',{...input,recoveryCode:'wrong'}),'recover')).status,401);
 const fresh=createAccountHandler({getStore:()=>h.store,now:h.now});assert.equal((await fresh(ctx('login',input),'login')).status,429);
 const broken=createAccountHandler({getStore:()=>{throw new Error('secret storage detail')}});const r=await broken(ctx('login',input),'login');assert.equal(r.status,503);assert(!(await r.text()).includes('secret'));
});
test('protected cloud routes require password session, including former Feishu callback',async()=>{
 for(const handler of [generate,document,media,documentLogin,callback,copydesk])assert.equal((await handler(ctx('other'))).status,401);
});
test('EdgeOne parsed body adapter can register without depending on Request.body being a stream',async()=>{
 const h=setup(),c=ctx('register',input);Object.defineProperty(c.request,'body',{value:input});c.request._rawBodyBuffer=Buffer.from(JSON.stringify(input));assert.equal((await h.handler(c,'register')).status,201);
});


test('email, Chinese, punctuation and names outside the old length range can register and log in',async()=>{
 for(const name of ['a','林里 工作坊','Tester+Team@example.com','a'.repeat(60),'../<团队>']){
  const h=setup(),registered=await register(h,name),normalized=name.trim().toLowerCase();
  assert.equal(registered.data.user.name,normalized);
  assert(h.store.records.has('users/'+sha(normalized)));
  assert([...h.store.records.keys()].filter(k=>k.startsWith('users/')).every(k=>/^users\/[a-f0-9]{64}$/.test(k)));
  const login=await h.handler(ctx('login',{...input,name:' '+name.toUpperCase()+' '}),'login');assert.equal(login.status,200);
  const session=await accountSession(ctx('session',{},cookie(login)).request,{store:h.store,now:h.now});assert.equal(session.user.id,registered.data.user.id);
  assert.equal((await h.handler(ctx('register',{...input,name:name.toUpperCase()}),'register')).status,409);
 }
});
