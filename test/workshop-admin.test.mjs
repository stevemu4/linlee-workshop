import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {accountSession} from '../lib/account-auth.mjs';
import {createWorkshopAdmin} from '../lib/workshop-admin.mjs';
import {measureUsage,trackModelFetch} from '../lib/model-usage.mjs';

const owner='10000000-0000-4000-8000-000000000001';
const member='20000000-0000-4000-8000-000000000002';
const origin='https://linleework.auspex-ai.cn';
const env={WORKSHOP_ADMIN_IDS:owner,PUBLIC_SITE_URL:origin};
const path='/api/admin/workshop';
const stamp=Date.parse('2026-11-10T16:01:00Z');
const hash=value=>createHash('sha256').update(value).digest('hex');
const context=(query='',data,from=origin)=>({env,request:new Request(origin+path+query,data===undefined?{}:{
 method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(data),
})});

test('admin routes reject anonymous and ordinary members before privileged queries',async()=>{
 const blocked=createWorkshopAdmin({getStore:()=>assert.fail('privileged store invoked'),session:async()=>({user:{id:member}})});
 const anon=createWorkshopAdmin();
 assert.equal((await anon(context())).status,401);
 assert.equal((await blocked(context('?view=accounts'))).status,403);
 assert.equal((await blocked(context('',{action:'budget',cents:20}))).status,403);
});

test('admin actions require same origin and protect privileged accounts',async()=>{
 const calls=[];
 const store={
  adminUsers:async query=>{calls.push(query);return {users:[{id:owner,name:'管理员'},{id:member,name:'成员'}],counts:{total:2,disabled:0}}},
  adminAccess:async data=>{calls.push(data);return {updated:true}},
  setJSON:async(...values)=>calls.push(values),
 };
 const api=createWorkshopAdmin({session:async()=>({user:{id:owner}}),getStore:()=>store,now:()=>stamp});
 const response=await api(context('?view=accounts&page=2&q=ALICE'));
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 assert.deepEqual((await response.json()).users.map(x=>x.isAdmin),[true,false]);
 assert.deepEqual(calls[0],{offset:25,search:'alice',status:'',from:'2026-11-05',to:'2026-11-12'});
 assert.equal((await api(context('',{id:member,name:'成员',action:'suspend'},'https://elsewhere.invalid'))).status,403);
 assert.equal((await api(context('',{id:owner,name:'管理员',action:'revoke'}))).status,403);
 assert.equal((await api(context('',{id:member,name:'  成员  ',action:'suspend'}))).status,200);
 assert.equal(calls[1].key,'users/'+hash('成员'));assert.equal(calls[1].actor,owner);assert.equal(calls[1].id,member);
 assert.equal((await api(context('',{action:'budget',cents:100.3}))).status,400);
 assert.equal((await api(context('',{action:'budget',cents:2500}))).status,200);
 assert.equal(calls[2][1].cents,2500);
});

test('usage dates follow Beijing midnight and today remains unfiltered',async()=>{
 const calls=[];
 const store={adminUsage:async x=>{calls.push(x);return {series:[],events:[],hasNext:false}},get:async()=>({cents:1000})};
 const api=createWorkshopAdmin({session:async()=>({user:{id:owner}}),getStore:()=>store,now:()=>stamp});
 const result=await (await api(context('?days=7&tool=copydesk&page=2'))).json();
 assert.equal(result.day,'2026-11-11');
 assert.equal(result.budgetCents,1000);
 assert.deepEqual(calls,[
  {from:'2026-11-05',to:'2026-11-12',tool:'copydesk',offset:25},
  {from:'2026-11-11',to:'2026-11-12',tool:'',offset:0},
 ]);
});

test('account drilldown uses the selected immutable account ID and supports the full retention window',async()=>{
 const calls=[];
 const store={adminUsage:async params=>{calls.push(params);return {series:[],events:[],hasNext:false}}};
 const api=createWorkshopAdmin({session:async()=>({user:{id:owner}}),getStore:()=>store,now:()=>stamp});
 assert.equal((await api(context('?accountId=member'))).status,400);
 assert.equal(calls.length,0);
 const response=await api(context('?accountId='+member+'&days=90&tool=briefing'));
 assert.equal(response.status,200);
 assert.deepEqual(calls,[{from:'2026-08-14',to:'2026-11-12',tool:'briefing',offset:0,accountId:member}]);
 assert.equal((await response.json()).days,90);
});

test('legacy sessions continue until access revocation and never revive after re-enabling',async()=>{
 const raw='a'.repeat(43),accountKey=hash('member'),userKey='users/'+accountKey;
 const oldKey='sessions/'+hash(raw);
 const user={id:member,name:'member'};
 const legacy={userId:member,accountKey,version:1,expiresAt:stamp+3600000};
 const records=new Map([[userKey,user],[oldKey,legacy],['credentials/'+member+'/0000000001',{version:1}]]);
 const req=new Request(origin,{headers:{Cookie:'__Host-linleework-session='+raw}});
 const verify=()=>accountSession(req,{store:{get:async key=>records.get(key)},now:()=>stamp});
 assert.equal((await verify()).user.id,member);
 user.disabled=true;user.accessEpoch='revocation-1';
 assert.equal(await verify(),null);
 user.disabled=false;assert.equal(await verify(),null);
 legacy.accessEpoch=user.accessEpoch;
 assert.equal((await verify()).user.id,member);
});

test('ledger uses upstream token receipts, marks unknown pricing and preserves tool behavior',async()=>{
 const seen=[];
 const payload={model:'deepseek-flash',usage:{prompt_tokens:1200,prompt_cache_hit_tokens:1000,completion_tokens:200}};
 const opts={env:{ACCOUNT_STORE_URL:'fixture',ACCOUNT_STORE_TOKEN:'fixture'},account:{id:member,name:'Member'},tool:'copydesk',operation:'write',now:()=>stamp,
  getStore:()=>({setJSON:async(...data)=>seen.push(data)})};
 const call=trackModelFetch(async()=>Response.json(payload),opts);
 const response=await call('https://api.deepseek.com/chat/completions',{body:'private prompt'});
 assert.deepEqual(await response.json(),payload);
 assert.match(seen[0][0],/^usage\/2026-11-11\//);
 assert.deepEqual(measureUsage(payload,payload.model,'https://api.deepseek.com'),{input:1200,output:200,cached:1000,costMicros:2040});
 assert.equal(seen[0][1].costMicros,2040);
 assert.equal(seen[0][2].onlyIfNew,true);
 assert(!JSON.stringify(seen).includes('private prompt'));
 assert.equal(measureUsage(payload,payload.model,'https://model.example').costMicros,null);
 assert.equal(measureUsage({},payload.model,'https://api.deepseek.com').input,null);
 await assert.rejects(trackModelFetch(async()=>{throw new Error('provider_timeout')},opts)('https://api.deepseek.com/chat/completions'),/provider_timeout/);
 assert.equal(seen[1][1].outcome,'network-error');
 assert.equal(seen[1][1].costMicros,null);
});

