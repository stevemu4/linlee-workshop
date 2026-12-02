import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicHandler} from '../lib/public-api.mjs';
test('anonymous API admits valid data, rejects cross-origin and rate-limits without trusting forwarded IP',async()=>{
  let time=0,calls=0;
  const handler=createPublicHandler({now:()=>time,generate:async(request,env,{clientKey})=>{assert(clientKey);assert.equal((await request.json()).source.length,40);calls++;return Response.json({result:{}})}});
  const ctx=(origin='https://briefing.auspex-ai.cn',source='项目材料'.repeat(10))=>({request:new Request('https://briefing.auspex-ai.cn/api/generate',{method:'POST',headers:{origin,'content-type':'application/json','x-forwarded-for':String(Math.random())},body:JSON.stringify({source})}),env:{DEEPSEEK_API_KEY:'test'},clientIp:'test-client'});
  assert.equal((await handler(ctx('https://other.example'))).status,403);
  assert.equal((await handler(ctx(undefined,'短'))).status,400);
  assert.equal(calls,0);
  for(let i=0;i<12;i++)assert.equal((await handler(ctx())).status,200);
  assert.equal((await handler(ctx())).status,429);assert.equal(calls,12);
  time=3600001;assert.equal((await handler(ctx())).status,200);
});

test('cloud proxy internal URL accepts configured public origin and rejects forged origin',async()=>{
 const h=createPublicHandler({generate:async(_r,_e,{allowedOrigins})=>Response.json({allowedOrigins})});
 const ctx=origin=>({request:new Request('http://internal-worker/api/generate',{method:'POST',headers:{origin},body:JSON.stringify({source:'测试资料'.repeat(10)})}),clientIp:'test',env:{DEEPSEEK_API_KEY:'test',PUBLIC_ORIGINS:'https://briefing.auspex-ai.cn'}});
 assert.equal((await h(ctx('https://briefing.auspex-ai.cn'))).status,200);
 assert.equal((await h(ctx('https://other.example'))).status,403);
});
