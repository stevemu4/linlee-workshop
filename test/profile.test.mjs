import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalAccountStore} from '../server/local-account-store.mjs';
import {createAccountHandler} from '../lib/account-auth.mjs';
import {beijingDay} from '../lib/model-usage.mjs';
test('personal profile and period usage belong to the signed-in account',async()=>{
 const store=createLocalAccountStore(':memory:',{allowCreate:true});
 try{
 const origin='https://workshop.example',env={PUBLIC_SITE_URL:origin,ACCOUNT_STORE_ADAPTER:store};
 const run=createAccountHandler({rateLimit:false});
 const request=(action,{cookie='',id='',body,query='',from=origin}={})=>run({env,request:new Request(origin+'/api/auth/'+action+query,{
  method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:from,Cookie:cookie,'X-Workshop-Account':id},...(body?{body:JSON.stringify(body)}:{})
 })},action);
 async function register(name){const res=await request('register',{body:{name,password:'sample-password'}});assert.equal(res.status,201);return {cookie:res.headers.getSetCookie()[0].split(';')[0],id:(await res.json()).user.id}}
 const a=await register('a'),b=await register('b'),day=beijingDay(Date.now());
 await store.setJSON('usage/'+day+'/a',{accountId:a.id,input:12,output:4,tool:'briefing',outcome:'response'});
 await store.setJSON('usage/'+day+'/b',{accountId:b.id,input:999,output:3,tool:'studio',outcome:'response'});
 const own=await request('profile',{...a,query:'?days=1&accountId='+b.id});
 assert.equal(own.status,200);const {series}=await own.json();assert.equal(series.length,1);assert.equal(series[0].input,12);assert.equal(series[0].output,4);
 assert.equal((await request('profile')).status,401);
 assert.equal((await request('profile',{...a,id:b.id})).status,409);
 const body={nickname:'测试昵称',avatar:''};
 assert.equal((await request('profile',{...a,body,from:'https://other.example'})).status,403);
 assert.equal((await request('profile',{...a,body:{...body,avatar:'invalid'}})).status,400);
 assert.equal((await request('profile',{...a,body})).status,200);
 assert.equal((await (await request('session',a)).json()).user.nickname,body.nickname);
 assert.equal((await (await request('session',b)).json()).user.nickname,undefined);
 }finally{store.close()}
});
