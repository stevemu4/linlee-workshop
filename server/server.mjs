import {merchRecognitionEndpoint} from './merch-recognition.mjs';
import {merchFeishuEndpoint} from './merch-workshop.mjs';
import {isWorkshopFontAsset,cacheWorkshopFont} from '../lib/workshop-fonts.mjs';
import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,sep,extname,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {accountSession} from '../lib/account-auth.mjs';
import {isCalculatorReaderAsset,secureCalculatorReaderPage} from '../lib/calculator-reader-static.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const paths=['generate','calculator/generate','copydesk/generate','admin/workshop',...['profile','session','register','login','logout','password','recover'].map(x=>'auth/'+x),...['session','login','logout','callback','document','media'].map(x=>'feishu/'+x)];
const routes=new Map(await Promise.all(paths.map(async p=>['/api/'+p,(await import('../cloud-functions/api/'+p+'.js')).onRequest])));
const {projectEndpoint,createProjectStore}=await import('./cloud-projects.mjs');
routes.set('/api/projects',projectEndpoint);
const {createTeamStore,teamEndpoint}=await import('./campaign-team.mjs');
routes.set('/api/team',teamEndpoint);
routes.set('/api/merch/feishu',merchFeishuEndpoint);
routes.set('/api/merch/recognize',merchRecognitionEndpoint);
const publicPaths=new Set(['/calculator-ai.html','/calculator-ai.js','/login.html','/login.css','/login.js','/favicon.svg','/favicon.ico','/apple-touch-icon.png']);
const types={'.mjs':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.ico':'image/x-icon','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.pdf':'application/pdf','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
const headers={'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow, noarchive','X-Workshop-Host':'company-server'};
const json=(error,status)=>Response.json({error},{status});
const loopback=ip=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip);

// The proxy overwrites X-Real-IP. Never trust forwarding headers from a direct client.
export function clientAddress(req){const raw=req.headers['x-real-ip'];return loopback(req.socket.remoteAddress)&&typeof raw==='string'&&raw.length<=64?raw:req.socket.remoteAddress||'unknown'}

export function createWorkshopHandler({env=process.env,dist=resolve(root,'dist'),verifySession=accountSession,apiRoutes=routes}={}){
 const origin=new URL(env.PUBLIC_SITE_URL||'https://linleework.auspex-ai.cn').origin;
 if(!origin.startsWith('https://'))throw new Error('PUBLIC_SITE_URL must use HTTPS');
 return async function(req,res){
  try{
   if(!req.url?.startsWith('/')||req.url.startsWith('//'))return await send(json('请求地址无效。',400));
   const url=new URL(req.url,origin);
   let pathname;try{pathname=decodeURIComponent(url.pathname)}catch{return await send(json('请求地址无效。',400))}
   if(pathname.includes('\0')||pathname.includes('\\'))return await send(json('请求地址无效。',400));
   const method=req.method||'GET';
   if(!['GET','HEAD','POST'].includes(method))return await send(json('请求方式不支持。',405));
   const max=1024*1024;
   if(Number(req.headers['content-length'])>max){req.resume();return await send(json('提交内容过长。',413))}
   const chunks=[];let bytes=0;
   for await(const chunk of req){bytes+=chunk.length;if(bytes>max){return await send(json('提交内容过长。',413))}chunks.push(chunk)}
   const raw=Buffer.concat(chunks),incoming=new Headers();
   for(const [key,value] of Object.entries(req.headers))if(value!==undefined&&!['host','connection','transfer-encoding'].includes(key))incoming.set(key,Array.isArray(value)?value.join(', '):value);
   const controller=new AbortController();res.once('close',()=>{if(!res.writableEnded)controller.abort()});
   const request=new Request(url,{method,headers:incoming,...(!['GET','HEAD'].includes(method)?{body:raw}:{}),signal:controller.signal});
   request._rawBodyBuffer=raw;
   if(pathname.startsWith('/api/')){
    const handler=apiRoutes.get(pathname);
    return await send(handler?await handler({request,env,clientIp:clientAddress(req)}):json('接口不存在。',404));
   }
   if(!['GET','HEAD'].includes(method))return await send(json('请使用 GET 请求。',405));
   if(!publicPaths.has(pathname)&&!isCalculatorReaderAsset(pathname)&&!isWorkshopFontAsset(pathname)){
    let session;try{session=await verifySession(request,{env})}catch{return await send(json('账号验证暂时不可用，请稍后重试。',503))}
    if(!session?.user?.id)return await send(new Response(null,{status:303,headers:{Location:'/login.html'}}));
   }
   // Serve only built assets. Resolve symlinks before checking the directory boundary.
   if (pathname === '/campaign' || pathname === '/campaign/' || pathname === '/campaign/index.html') {
    return await send(new Response(null, {status:302, headers:{Location:'/#campaign'}}));
   }
   const candidate=resolve(dist,'.'+(pathname==='/'?'/index.html':pathname));
   if(!candidate.startsWith(resolve(dist)+sep))return await send(json('页面不存在。',404));
   try{
    const base=await realpath(dist),file=await realpath(candidate);
    if(!file.startsWith(base+sep)||(await stat(file)).isDirectory())return await send(json('页面不存在。',404));
    const content=await readFile(file);
    const fileHeaders=new Headers({'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':String(content.length)});
    secureCalculatorReaderPage(pathname,fileHeaders);
    return await send(new Response(content,{headers:fileHeaders}),isWorkshopFontAsset(pathname));
   }catch(e){if(['ENOENT','ENOTDIR'].includes(e.code))return await send(json('页面不存在。',404));throw e}
  }catch{return await send(json('服务暂时不可用，请稍后重试。',503))}
  async function send(response,fontAsset=false){
   if(res.destroyed||res.writableEnded)return;
   res.statusCode=response.status;
   for(const [name,value] of response.headers)if(name.toLowerCase()!=='set-cookie')res.setHeader(name,value);
   const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);
   for(const [name,value] of Object.entries(headers))res.setHeader(name,value);
   if(fontAsset){const fontHeaders=new Headers();cacheWorkshopFont(fontHeaders);for(const [name,value] of fontHeaders)res.setHeader(name,value);res.removeHeader('Vary')}
   if(req.method==='HEAD'){res.end();return}
   res.end(Buffer.from(await response.arrayBuffer()));
  }
 };
}

export function createWorkshopServer(options){const server=http.createServer(createWorkshopHandler(options));server.requestTimeout=130000;server.headersTimeout=15000;return server}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const port=Number(process.env.PORT||3220);
 const env={...process.env};
 if(env.ACCOUNT_STORE_SQLITE){
  const {createLocalAccountStore}=await import('./local-account-store.mjs');
  env.ACCOUNT_STORE_ADAPTER=createLocalAccountStore(env.ACCOUNT_STORE_SQLITE);
  env.CAMPAIGN_STORE=createTeamStore(join(dirname(env.ACCOUNT_STORE_SQLITE),'marketing-team.sqlite'));
  env.PROJECT_STORE=createProjectStore(join(dirname(env.ACCOUNT_STORE_SQLITE),'projects.sqlite'));
 }
 const server=createWorkshopServer({env});server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({event:'workshop_listening',host:'127.0.0.1',port})));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),120000).unref()});
}
