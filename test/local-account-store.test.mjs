import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createLocalAccountStore} from '../server/local-account-store.mjs';
import {createAccountHandler,accountSession} from '../lib/account-auth.mjs';
import {trackModelFetch} from '../lib/model-usage.mjs';

test('SQLite persists records, rejects duplicate claims and atomically bounds concurrent reservations',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'workshop-sqlite-')),file=join(dir,'accounts.sqlite');
 assert.throws(()=>createLocalAccountStore(file),/not_migrated/);
 let a=createLocalAccountStore(file,{allowCreate:true}),b=createLocalAccountStore(file);
 try{
  const outcomes=await Promise.allSettled([a,b,a,b].map((s,i)=>s.setJSON('users/unique',{i},{onlyIfNew:true})));
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.ok(outcomes.filter(r=>r.status==='rejected').every(r=>r.reason.code==='PRECONDITION_FAILED'));
  const grants=await Promise.all(Array.from({length:30},(_,i)=>(i%2?a:b).reserve('limits/concurrent',7,Date.now()+60000)));
  assert.equal(grants.filter(Boolean).length,7);
  await a.setJSON('sessions/expired',{expiresAt:Date.now()-100});
  assert.equal(await b.get('sessions/expired'),null);
  assert.deepEqual((await b.list({prefix:'users/'})).blobs,[{key:'users/unique'}]);
  a.close();a=createLocalAccountStore(file);
  assert.deepEqual(await a.get('users/unique'),{i:0});
  assert.equal(statSync(file).mode&0o777,0o600);
 }finally{a.close();b.close();rmSync(dir,{recursive:true,force:true})}
});

test('real password login, password changes, recovery and logout use SQLite and revoke old sessions',async()=>{
 const store=createLocalAccountStore(':memory:',{allowCreate:true});
 const origin='https://linleework.linlee.com.cn',env={PUBLIC_SITE_URL:origin,ACCOUNT_STORE_ADAPTER:store};
 const auth=createAccountHandler({rateLimit:false}),name='sqlite-fixture',password='Test-original-password';
 const call=(action,data,cookie='')=>auth({env,request:new Request(origin+'/api/auth/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)})},action);
 const cookie=r=>r.headers.getSetCookie().find(x=>x.startsWith('__Host-linleework-session=')).split(';')[0];
 const session=c=>accountSession(new Request(origin,{headers:{Cookie:c}}),{env});
 try{
  const registered=await call('register',{name,password});assert.equal(registered.status,201);
  const body=await registered.json(),first=cookie(registered);
  env.WORKSHOP_ADMIN_IDS=body.user.id;
  assert.equal((await call('login',{name,password:'Wrong-password'})).status,401);
  const login=await call('login',{name,password});assert.equal(login.status,200);assert.equal((await login.json()).user.isAdmin,true);
  const changed=await call('password',{name,password:'New-password-123',currentPassword:password},first);assert.equal(changed.status,200);
  assert.equal(await session(first),null);assert.equal(await session(cookie(login)),null);
  assert.equal((await call('login',{name,password})).status,401);
  const next=await changed.json(),newCookie=cookie(changed);
  const recovered=await call('recover',{name,password:'Recovered-password-123',recoveryCode:next.recoveryCode});assert.equal(recovered.status,200);
  assert.equal(await session(newCookie),null);
  assert.equal((await call('recover',{name,password:'Another-password',recoveryCode:next.recoveryCode})).status,401);
  const last=cookie(recovered);assert.ok(await session(last));
  assert.equal((await call('logout',{},last)).status,200);assert.equal(await session(last),null);
 }finally{store.close()}
});

test('SQLite retains admin suspension, revocation and per-account usage without remote credentials',async()=>{
 const store=createLocalAccountStore(':memory:',{allowCreate:true}),id=randomUUID(),actor=randomUUID(),epoch=randomUUID();
 const key='users/'+createHash('sha256').update('member').digest('hex');
 try{
  await store.setJSON(key,{id,name:'member',createdAt:Date.now()});
  assert.deepEqual(await store.adminAccess({key,id,actor,epoch,action:'suspend'}),{updated:true});
  assert.equal((await store.get(key)).disabled,true);
  await store.adminAccess({key,id,actor,epoch:randomUUID(),action:'enable'});
  assert.equal((await store.get(key)).accessEpoch,epoch);
  const now=Date.parse('2026-11-10T10:00:00Z');
  const tracked=trackModelFetch(async()=>Response.json({model:'deepseek-flash',usage:{prompt_tokens:10,completion_tokens:5}}),{
   env:{ACCOUNT_STORE_ADAPTER:store},account:{id,name:'member'},tool:'copydesk',operation:'write',now:()=>now});
  await tracked('https://api.deepseek.com/chat/completions',{});
  const users=await store.adminUsers({from:'2026-11-10',to:'2026-11-11',search:'',status:'',offset:0});
  assert.equal(users.users[0].usage.calls,1);
  const usage=await store.adminUsage({from:'2026-11-10',to:'2026-11-11',tool:'copydesk',accountId:id,offset:0});
  assert.equal(usage.events.length,1);assert.equal(usage.events[0].accountId,id);
  assert.equal((await store.adminUsage({from:'2026-11-10',to:'2026-11-11',tool:'',accountId:actor,offset:0})).events.length,0);
 }finally{store.close()}
});
