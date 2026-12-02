import test from 'node:test';
import assert from 'node:assert/strict';
import {middleware} from '../middleware.js';
const origin='https://workshop.example';
const context=(path,method='GET',cookie='')=>({request:new Request(origin+path,{method,headers:{cookie}})});
test('versioned font assets are public while neighboring routes stay protected',async()=>{
 for(const file of ['misans.css','NOTICE.txt','LICENSE.pdf','regular-0.woff2','medium-20.woff2','demibold-1.woff2','bold-187.woff2']){
  const response=await middleware({...context('/fonts/misans-v4.003/'+file),next:()=>new Response('font')});
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/public.*immutable/);
 }
 for(const path of ['/fonts/misans-v4.003/private.js','/fonts/misans-v4.003/sub/regular-0.woff2','/fonts/other.css']){
  const response=await middleware({...context(path),next:()=>{throw new Error('must not serve')}});assert.equal(response.status,303);
 }
 const missing=await middleware({...context('/fonts/misans-v4.003/bold-999.woff2'),next:()=>new Response('missing',{status:404})});assert.equal(missing.headers.get('cache-control'),null);
});
test('edge blocks calculator, template, bundles and alternate paths; leaves login and cloud routing available',async()=>{
 for(const path of ['/','/calculator/index.html','/calculator/','/briefing-template.pptx','/assets/index.js','/index.html','/any/path']){
  let next=false;const response=await middleware({...context(path),next:()=>{next=true;return new Response('secret')}});assert.equal(response.status,303);assert.equal(next,false);assert.equal(response.headers.get('location'),'/login.html');assert.match(response.headers.get('cache-control'),/no-store/);
 }
 for(const path of ['/login.html','/login.css','/login.js','/api/auth/session','/api/feishu/callback'])assert.equal((await middleware({...context(path),next:()=>new Response('public')})).status,200);
});
test('edge verifies opaque cookie server-side, refuses outages and forged identities, prevents caching',async()=>{
 const c={...context('/calculator/index.html','GET','__Host-linleework-session=fake'),next:()=>new Response('private page')};
 assert.equal((await middleware(c,async()=>{throw new Error('offline')})).status,503);
 assert.equal((await middleware(c,async()=>Response.json({user:null}))).status,303);
 const response=await middleware(c,async(url,options)=>{assert.equal(url,origin+'/api/auth/session');assert.equal(options.redirect,'error');return Response.json({user:{id:'valid'}})});assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);assert.equal(response.headers.get('vary'),'Cookie');
});
test('inline calculator reader assets load without a session and restrict which site can embed the page',async()=>{
 const get=path=>middleware({...context(path),next:()=>new Response('static')});
 const page=await get('/calculator-reader-inline.html');
 assert.equal(page.status,200);
 assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'self' https:\/\/linlee\.auspex-ai\.cn;/);
 assert.match(page.headers.get('cache-control'),/no-store/);
 assert.equal((await get('/calculator-reader-inline.js')).status,200);
 assert.equal((await get('/calculator-reader.html')).status,303);
});
test('edge verification works in runtimes without AbortSignal.timeout',async()=>{
 const timeout=AbortSignal.timeout;try{AbortSignal.timeout=undefined;const r=await middleware({...context('/','GET','__Host-linleework-session=fake'),next:()=>new Response('page')},async()=>Response.json({user:{id:'valid'}}));assert.equal(r.status,200)}finally{AbortSignal.timeout=timeout}
});
