import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {startAuth,finishAuth,getSession,authStatus,disconnect,FEISHU_SCOPES} from '../lib/feishu-auth.mjs';
import {parseFeishuUrl,renderDocument,readFeishuDocument,createDocumentHandler} from '../lib/feishu-document.mjs';
const origin='https://briefing.auspex-ai.cn';
const env={FEISHU_ENABLED:'true',FEISHU_APP_ID:'test-app',FEISHU_APP_SECRET:'test-secret',FEISHU_SESSION_SECRET:'ab'.repeat(32),PUBLIC_SITE_URL:origin};
const cookies=r=>r.headers.getSetCookie().filter(c=>!c.includes('Max-Age=0')).map(c=>c.split(';')[0]).join('; ');
async function login(token='test-user-token'){
 const start=await startAuth({request:new Request(origin+'/api/feishu/login',{method:'POST',headers:{origin}}),env});
 const url=new URL((await start.json()).url);const urlObject=url;let exchanged=false;
 const response=await finishAuth({request:new Request(origin+'/api/feishu/callback?code=one-time&state='+url.searchParams.get('state'),{headers:{cookie:cookies(start)}}),env},{fetcher:async(url,options)=>{exchanged=true;assert.equal(url,'https://open.feishu.cn/open-apis/authen/v2/oauth/token');assert.equal(options.headers['Content-Type'],'application/json');const d=JSON.parse(options.body);assert.equal(d.scope,FEISHU_SCOPES);assert.equal(d.redirect_uri,origin+'/api/feishu/callback');assert(d.code_verifier.length>=43);assert.equal(createHash('sha256').update(d.code_verifier).digest('base64url'),urlObject.searchParams.get('code_challenge'));return Response.json({access_token:token,expires_in:7200})}});
 assert(exchanged);assert.equal(response.headers.get('location'),origin+'/?feishu=connected');return {start,response};
}
test('OAuth requires same-origin POST; secrets and tokens never appear in JSON',async()=>{
 assert.equal((await startAuth({request:new Request(origin+'/api/feishu/login'),env})).status,405);
 assert.equal((await startAuth({request:new Request(origin+'/api/feishu/login',{method:'POST',headers:{origin:'https://evil.example'}}),env})).status,403);
 const {start,response}=await login('secret-user-access-token');
 assert(start.headers.getSetCookie()[0].includes('HttpOnly; Secure; SameSite=Lax'));
 assert(!cookies(response).includes('secret-user-access-token'));
 const request=new Request(origin+'/api/feishu/session',{headers:{cookie:cookies(response)}});
 assert.equal(getSession(request,env).token,'secret-user-access-token');
 const status=await (await authStatus({request,env})).json();assert.equal(status.connected,true);assert(!JSON.stringify(status).includes('token'));
 const tampered=cookies(response).replace(/session-0=./,'session-0=!');assert.equal(getSession(new Request(origin,{headers:{cookie:tampered}}),env),null);
 const logout=await disconnect({request:new Request(origin+'/api/feishu/logout',{method:'POST',headers:{origin,cookie:cookies(response)}}),env});assert.equal(logout.headers.getSetCookie().length,4);
});
test('OAuth rejects forged, cross-browser and unicode state without exchanging code',async()=>{
 const {start}=await login();
 for(const state of ['bad','汉'.repeat(43)]){const r=await finishAuth({request:new Request(origin+'/api/feishu/callback?code=x&state='+encodeURIComponent(state),{headers:{cookie:cookies(start)}}),env},{fetcher:()=>{throw new Error('must not call')}});assert.equal(r.headers.get('location'),origin+'/?feishu=invalid_state')}
 const r=await finishAuth({request:new Request(origin+'/api/feishu/callback?code=x&state='+'a'.repeat(43)),env});assert.equal(r.headers.get('location'),origin+'/?feishu=invalid_state');
});
test('long user token roundtrips through encrypted cookie chunks',async()=>{
 const token='private-token-'+ 'x'.repeat(4100),{response}=await login(token);
 const active=response.headers.getSetCookie().filter(c=>!c.includes('Max-Age=0'));assert(active.length>1);assert(active.every(c=>c.length<4096));
 assert.equal(getSession(new Request(origin,{headers:{cookie:cookies(response)}}),env).token,token);
});
test('link parser rejects SSRF and accepts only Feishu docx/wiki links',()=>{
 assert.equal(parseFeishuUrl('https://team.feishu.cn/wiki/Examplee7e8b89c2?from=copy#part').url,'https://team.feishu.cn/wiki/Examplee7e8b89c2');
 for(const link of ['http://team.feishu.cn/wiki/Examplee7e8b89c2','https://feishu.cn.evil.com/wiki/Examplee7e8b89c2','https://u:p@team.feishu.cn/docx/Examplee7e8b89c2','https://127.0.0.1/docx/Examplee7e8b89c2','https://team.feishu.cn/base/Examplee7e8b89c2'])assert.throws(()=>parseFeishuUrl(link));
});
const text=(id,s,extra={})=>({block_id:id,text:{elements:[{text_run:{content:s,text_element_style:{secret:'not-source'}}}]},...extra});
const fixture=[{block_id:'docExamplee7e8b89c2',block_type:1,children:['head','table','image','embed']},text('head','方案正文'),{block_id:'table',table:{cells:['c1','c2','c3','c4'],property:{column_size:2,row_size:2}}},{block_id:'c1',children:['t1']},{block_id:'c2',children:['t2']},{block_id:'c3',children:['t3']},{block_id:'c4',children:['t4']},text('t1','物料'),text('t2','数量'),text('t3','海报'),text('t4','2'),{block_id:'image',image:{token:'imageTokenExamplee7e8b89c2'}},{block_id:'embed',sheet:{token:'not-source'}},text('orphan','不得导入的游离内容')];
test('document extraction preserves table rows and flags unread images/embeds without metadata leaks',()=>{
 const d=renderDocument(fixture,'docExamplee7e8b89c2');assert(d.text.includes('| 物料 | 数量 |\n| 海报 | 2 |'));assert.equal(d.tableCount,1);assert.equal(d.imageCount,1);assert.equal(d.warnings.length,1);assert.equal(d.assets.length,1);assert(!d.text.includes('imageTokenExamplee7e8b89c2'));assert(!d.text.includes('not-source'));assert(!d.text.includes('游离'));
});
test('wiki resolves docx and reads revision-pinned paginated blocks with the user token',async()=>{
 const calls=[];const result=await readFeishuDocument('https://team.feishu.cn/wiki/Examplee7e8b89c2','user-only',{fetcher:async(url,options)=>{calls.push(url);assert.equal(options.headers.Authorization,'Bearer user-only');assert.equal(options.redirect,'error');
 if(url.includes('get_node'))return Response.json({code:0,data:{node:{obj_type:'docx',obj_token:'docExamplee7e8b89c2',title:'节点'}}});
 if(!url.includes('/blocks?'))return Response.json({code:0,data:{document:{title:'验收方案',revision_id:9}}});
 assert(url.includes('document_revision_id=9'));return Response.json({code:0,data:url.includes('page_token=next')?{items:fixture.slice(2),has_more:false}:{items:fixture.slice(0,2),has_more:true,page_token:'next'}});
 }});assert.equal(calls.length,4);assert.equal(result.title,'验收方案');assert.equal(result.tableCount,1);
});
test('private document endpoint refuses anonymous and cross-origin callers before any read',async()=>{
 let reads=0;const handler=createDocumentHandler({reader:async()=>{reads++;return {text:'private'}}});
 const context=(originHeader=origin,cookie='')=>({request:new Request(origin+'/api/feishu/document',{method:'POST',headers:{origin:originHeader,cookie},body:JSON.stringify({url:'https://team.feishu.cn/wiki/Examplee7e8b89c2'})}),env,clientIp:'x'});
 assert.equal((await handler(context())).status,401);assert.equal((await handler(context('https://evil.example'))).status,403);assert.equal(reads,0);
 const {response}=await login();assert.equal((await handler(context(origin,cookies(response)))).status,200);assert.equal(reads,1);
});
test('permission failure does not return partial document contents',async()=>{
 await assert.rejects(readFeishuDocument('https://team.feishu.cn/docx/Examplee7e8b89c2','user-only',{fetcher:async()=>Response.json({code:1770002},{status:403})}),e=>e.status===403);
});

test('OAuth failure diagnostics contain only status and code, never provider descriptions or credentials',async()=>{
 const start=await startAuth({request:new Request(origin+'/api/feishu/login',{method:'POST',headers:{origin}}),env});
 const state=new URL((await start.json()).url).searchParams.get('state');
 const response=await finishAuth({request:new Request(origin+'/api/feishu/callback?code=test-code&state='+state,{headers:{cookie:cookies(start)}}),env},{fetcher:async()=>Response.json({code:20068,error_description:'sensitive-provider-detail'},{status:400})});
 assert.equal(response.headers.get('location'),origin+'/?feishu=failed_token_400_20068');
 assert(!JSON.stringify([...response.headers]).includes('sensitive-provider-detail'));
});

test('EdgeOne Node adapter receives separate cookie headers for login and logout',async()=>{
 const {response}=await login('private-token-'+ 'x'.repeat(4100));
 const wire=Object.fromEntries(response.headers)['set-cookie'];
 assert(Array.isArray(wire));assert.equal(wire.length,4);
 assert(wire[0].includes('Max-Age=0'));assert(wire.some(c=>c.startsWith('__Host-briefing-fs-session-1=')));
 const logout=await disconnect({request:new Request(origin+'/api/feishu/logout',{method:'POST',headers:{origin}}),env});
 assert.equal(Object.fromEntries(logout.headers)['set-cookie'].length,4);
});

test('linked Feishu documents are collected for one-click reading, excluding the document itself',()=>{
 const doc='docLINKEDTESTABCDEFG',blocks=[
  {block_id:doc,block_type:1,page:{elements:[]},children:['t1','t2','t3']},
  {block_id:'t1',parent_id:doc,block_type:2,text:{elements:[{text_run:{content:'项目信息包：'}},{mention_doc:{token:'Example73a4fd34ce3c',obj_type:16,url:'https://linlee.feishu.cn/wiki/Example73a4fd34ce3c',title:'鹅鸭杀联名项目信息包'}}]}},
  {block_id:'t2',parent_id:doc,block_type:2,text:{elements:[{text_run:{content:'订货通知',text_element_style:{link:{url:encodeURIComponent('https://linlee.feishu.cn/docx/Examplee451a966bbb4?from=from_copylink')}}}},{text_run:{content:'外部',text_element_style:{link:{url:encodeURIComponent('https://example.com/docx/Exampled682emnop')}}}}]}},
  {block_id:'t3',parent_id:doc,block_type:2,text:{elements:[{mention_doc:{url:`https://linlee.feishu.cn/docx/${doc}`,title:'本文'}}]}}];
 const d=renderDocument(blocks,doc);
 assert.deepEqual(d.links.map(x=>[x.title,x.url]),[['鹅鸭杀联名项目信息包','https://linlee.feishu.cn/wiki/Example73a4fd34ce3c'],['订货通知','https://linlee.feishu.cn/docx/Examplee451a966bbb4']]);
 assert(d.text.includes('鹅鸭杀联名项目信息包'));
});


test('document authorization state and token are bound to the current workshop session',async()=>{
 const site='__Host-linleework-session='+'a'.repeat(43),other='__Host-linleework-session='+'b'.repeat(43);
 const start=await startAuth({request:new Request(origin+'/api/feishu/login',{method:'POST',headers:{origin,cookie:site}}),env});
 const state=new URL((await start.json()).url).searchParams.get('state');
 const context=cookie=>({request:new Request(origin+'/api/feishu/callback?code=one-time&state='+state,{headers:{cookie:cookie+'; '+cookies(start)}}),env});
 const rejected=await finishAuth(context(other),{fetcher:()=>{throw new Error('must not exchange after account switch')}});
 assert.equal(rejected.headers.get('location'),origin+'/?feishu=invalid_state');
 const response=await finishAuth(context(site),{fetcher:async()=>Response.json({access_token:'document-only-test-token',expires_in:7200})});
 const session=cookie=>getSession(new Request(origin,{headers:{cookie:cookie+'; '+cookies(response)}}),env);
 assert.equal(session(site).token,'document-only-test-token');assert.equal(session(other),null);assert.equal(session(''),null);
});
