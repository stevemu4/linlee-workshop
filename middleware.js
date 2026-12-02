import {isWorkshopFontAsset,cacheWorkshopFont} from './lib/workshop-fonts.mjs';
import {isCalculatorReaderAsset,secureCalculatorReaderPage} from './lib/calculator-reader-static.mjs';

const publicPaths=new Set(['/calculator-ai.html','/calculator-ai.js','/login.html','/login.css','/login.js','/favicon.svg','/favicon.ico','/apple-touch-icon.png']);
function privateResponse(response,path){const headers=new Headers(response.headers);headers.set('Cache-Control','private, no-store, max-age=0');headers.set('CDN-Cache-Control','no-store');headers.set('Vary','Cookie');headers.set('X-Robots-Tag','noindex, nofollow, noarchive');secureCalculatorReaderPage(path,headers);return new Response(response.body,{status:response.status,headers})}
export async function middleware({request,next},fetchSession=fetch){
 try{
  const url=new URL(request.url);
  // Cloud functions enforce authentication directly, including their origin URLs.
  // Pass their responses through unchanged to preserve multiple Set-Cookie headers.
  if(url.pathname.startsWith('/api/'))return await next();
  if(isWorkshopFontAsset(url.pathname)){const response=await next();const headers=new Headers(response.headers);if(response.ok)cacheWorkshopFont(headers);return new Response(response.body,{status:response.status,headers})}
  if(isCalculatorReaderAsset(url.pathname))return privateResponse(await next(),url.pathname);
  if(publicPaths.has(url.pathname))return privateResponse(await next());
  const cookie=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>/^__Host-linleework-session=[A-Za-z0-9_-]+$/.test(x));
  let user=null;
  if(cookie){const response=await fetchSession(new URL('/api/auth/session',url.origin).href,{headers:{Cookie:cookie,Accept:'application/json'},redirect:'error',cache:'no-store'});if(!response.ok)throw new Error('session_unavailable');user=(await response.json()).user}
  if(!user?.id)return privateResponse(new Response(null,{status:303,headers:{Location:'/login.html'}}));
  return privateResponse(await next());
 }catch{return privateResponse(new Response('登录验证暂时不可用，请稍后刷新。',{status:503}))}
}
export const config = {
 matcher: ['/:path*']
};
