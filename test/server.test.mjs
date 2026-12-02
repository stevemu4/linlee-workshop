import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkshopServer,clientAddress} from '../server/server.mjs';

test('server preserves access boundaries, cookies, origin and static file isolation',async t=>{
 const temp=await mkdtemp(join(tmpdir(),'workshop-server-')),dist=join(temp,'dist');await mkdir(dist);
 await writeFile(join(dist,'index.html'),'private-workshop');await writeFile(join(dist,'login.html'),'public-login');await writeFile(join(temp,'secret.txt'),'must-not-serve');await symlink(join(temp,'secret.txt'),join(dist,'escape.txt'));
 const fonts=join(dist,'fonts/misans-v4.003');await mkdir(fonts,{recursive:true});
 await writeFile(join(fonts,'misans.css'),'font-styles');await writeFile(join(fonts,'regular-0.woff2'),'wOF2');await writeFile(join(fonts,'private.js'),'private');
 let context;
 const server=createWorkshopServer({dist,env:{PUBLIC_SITE_URL:'https://linleework.auspex-ai.cn'},verifySession:async req=>{
  if(req.headers.get('cookie')==='failure')throw new Error('unavailable');return req.headers.get('cookie')==='valid'?{user:{id:'synthetic'}}:null;
 },apiRoutes:new Map([['/api/test',async ctx=>{context=ctx;const r=Response.json({body:await ctx.request.json()});r.headers.append('Set-Cookie','one=a; Secure; HttpOnly');r.headers.append('Set-Cookie','two=b; Secure; HttpOnly');return r}]])});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true})});
 const base='http://127.0.0.1:'+server.address().port;
 const request=(path,options={})=>fetch(base+path,{redirect:'manual',...options});
 for(const alias of ['/campaign','/campaign/','/campaign/index.html']){
  const anon = await request(alias);
  assert.equal(anon.status,303);
  assert.equal(anon.headers.get('location'),'/login.html');
  const member = await request(alias,{headers:{cookie:'valid'}});
  assert.equal(member.status,302);
  assert.equal(member.headers.get('location'),'/#campaign');
 }

 let r=await request('/');assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/login.html');assert.match(r.headers.get('cache-control'),/no-store/);
 r=await request('/login.html');assert.equal(await r.text(),'public-login');
 r=await request('/fonts/misans-v4.003/misans.css');assert.equal(r.status,200);assert.equal(await r.text(),'font-styles');assert.match(r.headers.get('cache-control'),/public.*immutable/);assert.equal(r.headers.get('vary'),null);
 r=await request('/fonts/misans-v4.003/regular-0.woff2',{method:'HEAD'});assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'font/woff2');
 assert.equal((await request('/fonts/misans-v4.003/private.js')).status,303);
 assert.equal((await request('/fonts/misans-v4.003/regular-999.woff2')).status,404);
 r=await request('/',{headers:{cookie:'valid'}});assert.equal(await r.text(),'private-workshop');assert.equal(r.headers.get('x-workshop-host'),'company-server');
 assert.equal((await request('/',{headers:{cookie:'failure'}})).status,503);
 for(const path of ['/escape.txt','/.env','/server/server.mjs','/api/missing'])assert.equal((await request(path,{headers:{cookie:'valid'}})).status,404);
 r=await request('/api/test',{method:'POST',headers:{'content-type':'application/json','host':'evil.example','x-real-ip':'203.0.113.5'},body:JSON.stringify({hello:'world'})});
 assert.deepEqual((await r.json()).body,{hello:'world'});assert.equal(r.headers.getSetCookie().length,2);assert.equal(new URL(context.request.url).origin,'https://linleework.auspex-ai.cn');assert.equal(context.clientIp,'203.0.113.5');
 assert.equal((await request('/',{method:'HEAD',headers:{cookie:'valid'}})).status,200);
 assert.equal((await request('/login.html',{method:'POST',body:'x'})).status,405);
 assert.equal((await request('/api/test',{method:'POST',body:'x'.repeat(1024*1024+1)})).status,413);
 assert.equal(clientAddress({headers:{'x-real-ip':'spoofed'},socket:{remoteAddress:'203.0.113.9'}}),'203.0.113.9');
});

test('real API routes deny anonymous business requests and reject cross-origin account writes',async t=>{
 const server=createWorkshopServer({env:{PUBLIC_SITE_URL:'https://linleework.auspex-ai.cn'}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 for(const route of ['generate','copydesk/generate','feishu/document','feishu/media']){
  const r=await fetch(base+'/api/'+route,{method:'POST',headers:{'content-type':'application/json',origin:'https://linleework.auspex-ai.cn'},body:'{}'});assert.equal(r.status,401,route);
 }
 const session=await fetch(base+'/api/auth/session');assert.equal(session.status,200);assert.equal((await session.json()).user,null);
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:'{}'});assert.equal(login.status,403);
});
