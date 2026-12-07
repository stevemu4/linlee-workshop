import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMerchEndpoint} from '../server/merch-feishu.mjs';
import {preset} from '../public/merch/presets.mjs';

async function fixture(t,overrides={}) {
  const calls=[],stateDir=await mkdtemp(join(tmpdir(),'merch-unit-'));
  const api=async(url,init)=>{
    if(url.endsWith('/internal'))return Response.json({code:0,tenant_access_token:'mock-token',expire:7200});
    if(url.endsWith('/files')){assert.equal(init.body.get('file_type'),'stream');assert.ok(init.body.get('file').size>1000);calls.push('upload');return Response.json({code:0,data:{file_key:'mock-file'}});}
    assert.match(url,/\/messages\?receive_id_type=chat_id$/);
    const msg=JSON.parse(init.body);calls.push(msg);
    if(msg.msg_type==='file'&&overrides.failFile){overrides.failFile=false;return Response.json({code:42});}
    return Response.json({code:0,data:{message_id:'mock-'+msg.msg_type}});
  };
  const env={MERCH_FEISHU_APP_ID:'mock',MERCH_FEISHU_APP_SECRET:'mock',MERCH_FEISHU_CHAT_ID:'mock-group',
    MERCH_FEISHU_CHAT_NAME:'测试群',MERCH_FEISHU_MENTIONS:'[{"id":"ou_mock","name":"测试审批人"}]',PUBLIC_SITE_URL:'https://work.example',MERCH_FEISHU_STATE_DIR:stateDir,CAMPAIGN_STORE:{member:()=>overrides.deny?null:'planner'},...overrides.env};
  const route=createMerchEndpoint({requireWorkshop:handler=>handler,adminIds:()=>new Set(),fetchImpl:api});
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const request=new Request('https://work.example'+req.url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
    const result=await route({request,env,account:{id:'local-user'}});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(stateDir,{recursive:true,force:true});});
  const url='http://127.0.0.1:'+server.address().port+'/api/merch/feishu';
  const plan=preset('peach'),payload={requestId:'fixture-request-0001',plan};
  const post=(body=payload,origin='https://work.example')=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-Workshop-Account':'local-user'},body:JSON.stringify(body)});
  return {url,calls,post,payload,env,get:()=>fetch(url,{headers:{'X-Workshop-Account':'local-user'}})};
}
test('模拟飞书完整流程，话术、真实 XLSX、固定群和真实 at 结构',async t=>{
  const f=await fixture(t);assert.equal((await (await f.get()).json()).enabled,true);
  const a=await f.post();assert.equal(a.status,200);assert.deepEqual(f.calls.map(x=>typeof x==='string'?x:x.msg_type),['upload','post','file']);
  assert.equal(f.calls[1].receive_id,'mock-group');assert.match(f.calls[1].content,/12,004.00/);assert.match(f.calls[1].content,/"tag":"at"/);
  assert.equal(JSON.parse(f.calls[2].content).file_key,'mock-file');assert.equal((await f.post()).status,200);assert.equal(f.calls.length,3);
  assert.equal((await f.post({...f.payload,plan:{...f.payload.plan,name:'另一版'}})).status,409);
});
test('附件失败后的重试只补文件，使用相同的消息去重编号',async t=>{
  const f=await fixture(t,{failFile:true});const first=await f.post();assert.equal(first.status,502);assert.match((await first.json()).message,/话术已发送/);
  const next=await f.post();assert.equal(next.status,200);assert.deepEqual(f.calls.map(x=>typeof x==='string'?x:x.msg_type),['upload','post','file','file']);assert.equal(f.calls[2].uuid,f.calls[3].uuid);
});
test('拒绝无营销权限和非本站请求；未接入飞书仍可使用浏览器导出',async t=>{
  const no=await fixture(t,{deny:true});assert.equal((await no.get()).status,403);assert.equal((await no.post()).status,403);assert.equal(no.calls.length,0);
  const f=await fixture(t);assert.equal((await f.post(f.payload,'https://different.example')).status,403);
  const off=await fixture(t,{env:{MERCH_FEISHU_APP_SECRET:''}});assert.equal((await (await off.get()).json()).enabled,false);assert.equal((await off.post()).status,503);
});
test('错误方案不会发给飞书；并发双击只产生一组消息',async t=>{
  const f=await fixture(t);const bad={...f.payload,plan:{...f.payload.plan,rate:110}};
  assert.equal((await f.post(bad)).status,400);assert.equal(f.calls.length,0);
  const statuses=await Promise.all([f.post(),f.post()].map(async r=>(await r).status));assert.ok(statuses.includes(200));assert.ok(statuses.every(v=>v===200||v===409));
  assert.equal(f.calls.filter(x=>x.msg_type==='post').length,1);assert.equal(f.calls.filter(x=>x.msg_type==='file').length,1);
});
