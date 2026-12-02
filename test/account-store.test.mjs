import test from 'node:test';import assert from 'node:assert/strict';
import {createAccountStore} from '../lib/account-store.mjs';
const env={ACCOUNT_STORE_URL:'https://store.example.chatgpt.site',ACCOUNT_STORE_TOKEN:'server-only-test-token'};
test('private database adapter keeps credentials in a fixed server header and enforces atomic conflicts',async()=>{
 const calls=[];const store=createAccountStore(env,{fetcher:async(url,options)=>{calls.push(JSON.parse(options.body));assert.equal(url,env.ACCOUNT_STORE_URL+'/api/store');assert.equal(options.headers['OAI-Sites-Authorization'],'Bearer '+env.ACCOUNT_STORE_TOKEN);assert.equal(options.redirect,'error');const input=JSON.parse(options.body);return input.op==='set'?Response.json({code:'PRECONDITION_FAILED'},{status:409}):Response.json({value:{id:'test'},reserved:true,blobs:[]})}});
 assert.deepEqual(await store.get('users/x'),{id:'test'});await assert.rejects(store.setJSON('users/x',{}, {onlyIfNew:true}),e=>e.code==='PRECONDITION_FAILED');assert.equal(await store.reserve('limits/test',10,12345),true);assert.equal(calls[1].onlyIfNew,true);assert.equal(calls[2].max,10);
});
test('private store failures stay closed without returning provider secrets or accepting arbitrary hosts',async()=>{
 for(const origin of ['http://store.example.chatgpt.site','https://evil.example','https://store.example.chatgpt.site/path'])assert.throws(()=>createAccountStore({...env,ACCOUNT_STORE_URL:origin}));
 const store=createAccountStore(env,{fetcher:async()=>new Response('private provider detail',{status:500})});await assert.rejects(store.get('users/x'),e=>e.message==='account_store_unavailable');
});
