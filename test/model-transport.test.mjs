import test from 'node:test';
import assert from 'node:assert/strict';
import {modelFetch,httpsFetch} from '../lib/https-fetch.mjs';
test('model transport retries only bounded upstream availability failures',async()=>{
 let calls=0;const waits=[];const r=await modelFetch('https://api.deepseek.com',{}, {transport:async()=>{calls++;return new Response('',{status:calls<3?503:200})},wait:async ms=>waits.push(ms)});assert.equal(r.status,200);assert.equal(calls,3);assert.deepEqual(waits,[1000,2000]);
 calls=0;await modelFetch('https://api.deepseek.com',{}, {transport:async()=>{calls++;return new Response('',{status:401})}});assert.equal(calls,1);
 calls=0;const failed=await modelFetch('https://api.deepseek.com',{}, {transport:async()=>{calls++;return new Response('',{status:503})},wait:async()=>{}});assert.equal(failed.status,503);assert.equal(calls,3);
});
test('model transport preserves cancellation and requires HTTPS',async()=>{
 await assert.rejects(httpsFetch('http://api.deepseek.com'),/HTTPS required/);
 const signal=AbortSignal.abort();let calls=0;await assert.rejects(modelFetch('https://api.deepseek.com',{signal},{transport:async()=>{calls++;return new Response('')}}));assert.equal(calls,0);
});
