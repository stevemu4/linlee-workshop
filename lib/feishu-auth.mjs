import {httpsFetch} from './https-fetch.mjs';
import {randomBytes,createHash,createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto';
export const FEISHU_SCOPES='docx:document:readonly wiki:node:read docs:document.media:download sheets:spreadsheet:read';
const STATE='__Host-briefing-fs-state',SESSION='__Host-briefing-fs-session';
const CHUNKS=3,CHUNK_SIZE=2600;
export function siteOrigin(env){const u=new URL(env.PUBLIC_SITE_URL||'https://linleework.auspex-ai.cn');if(u.protocol!=='https:')throw new Error('invalid site origin');return u.origin}
export function configured(env){return env.FEISHU_ENABLED==='true'&&!!env.FEISHU_APP_ID&&!!env.FEISHU_APP_SECRET&&/^[a-f0-9]{64}$/i.test(env.FEISHU_SESSION_SECRET||'')}
export function json(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})}
export function sameOrigin(request,env){return request.headers.get('origin')===siteOrigin(env)}
function siteBinding(request){const raw=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-linleework-session='));return raw?createHash('sha256').update(raw).digest('hex'):null}
function cookies(request){return Object.fromEntries((request.headers.get('cookie')||'').split(';').map(x=>{const i=x.indexOf('=');return i<0?[]:[x.slice(0,i).trim(),x.slice(i+1)]}).filter(x=>x.length===2))}
function seal(data,env,kind){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(env.FEISHU_SESSION_SECRET,'hex'),iv);cipher.setAAD(Buffer.from(kind));const encrypted=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url')}
function unseal(value,env,kind){try{const b=Buffer.from(value||'','base64url');if(b.length<30||b.length>6000)return null;const d=createDecipheriv('aes-256-gcm',Buffer.from(env.FEISHU_SESSION_SECRET,'hex'),b.subarray(0,12));d.setAAD(Buffer.from(kind));d.setAuthTag(b.subarray(12,28));const data=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString());return data.exp>Date.now()?data:null}catch{return null}}
function cookie(name,value,seconds){return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.max(0,Math.floor(seconds))}`}
function clearSession(headers){for(let i=0;i<CHUNKS;i++)headers.append('Set-Cookie',cookie(`${SESSION}-${i}`,'',0))}
// EdgeOne's Node adapter uses Object.fromEntries(response.headers), which otherwise
// collapses repeated Set-Cookie headers. Preserve the array expected by res.writeHead.
function edgeOneCookies(response){
 const headers=response.headers,values=headers.getSetCookie();
 if(values.length>1){const entries=[...headers].filter(([name])=>name.toLowerCase()!=='set-cookie');
  Object.defineProperty(headers,Symbol.iterator,{value:function*(){yield* entries;yield ['set-cookie',values]}});
 }
 return response;
}
function redirect(env,result,headers=new Headers()){headers.set('Location',`${siteOrigin(env)}/?feishu=${result}`);headers.set('Cache-Control','no-store');headers.set('Referrer-Policy','no-referrer');return edgeOneCookies(new Response(null,{status:303,headers}))}
export function getSession(request,env){if(!configured(env))return null;const c=cookies(request);const session=unseal(Array.from({length:CHUNKS},(_,i)=>c[`${SESSION}-${i}`]||'').join(''),env,'session');return typeof session?.token==='string'&&session.token.length>0&&session.siteBinding===siteBinding(request)?session:null}
export async function authStatus({request,env}){if(request.method!=='GET')return json({error:'请使用 GET 请求。'},405);const session=getSession(request,env);return json({configured:configured(env),connected:!!session,mediaReady:!!session&&['docs:document.media:download','sheets:spreadsheet:read'].every(scope=>session.scopes?.split(' ').includes(scope)),expiresAt:session?new Date(session.exp).toISOString():undefined})}
export async function startAuth({request,env}){
 if(request.method!=='POST')return json({error:'请使用 POST 请求。'},405);
 if(!sameOrigin(request,env))return json({error:'请求来源不匹配。'},403);
 if(!configured(env))return json({error:'飞书连接尚未开放，请先使用上传或粘贴资料。'},503);
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
 const url=new URL('https://accounts.feishu.cn/open-apis/authen/v1/authorize');
 url.search=new URLSearchParams({client_id:env.FEISHU_APP_ID,response_type:'code',redirect_uri:siteOrigin(env)+'/api/feishu/callback',scope:FEISHU_SCOPES,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'consent'}).toString();
 const response=json({url:url.href});response.headers.append('Set-Cookie',cookie(STATE,seal({state,verifier,siteBinding:siteBinding(request),exp:Date.now()+600000},env,'state'),600));return response;
}
export async function finishAuth({request,env},{fetcher=httpsFetch}={}){
 if(request.method!=='GET')return json({error:'请使用 GET 请求。'},405);
 const headers=new Headers();headers.append('Set-Cookie',cookie(STATE,'',0));
 if(!configured(env))return redirect(env,'unavailable',headers);
 const params=new URL(request.url).searchParams,stored=unseal(cookies(request)[STATE],env,'state'),state=params.get('state')||'';
 if(!stored||stored.siteBinding!==siteBinding(request)||!/^[-_A-Za-z0-9]{43}$/.test(state)||!timingSafeEqual(Buffer.from(state),Buffer.from(stored.state)))return redirect(env,'invalid_state',headers);
 if(params.get('error')||!params.get('code'))return redirect(env,'cancelled',headers);
 let failure='exchange';
 try{
  const r=await fetcher('https://open.feishu.cn/open-apis/authen/v2/oauth/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',client_id:env.FEISHU_APP_ID,client_secret:env.FEISHU_APP_SECRET,code:params.get('code'),redirect_uri:siteOrigin(env)+'/api/feishu/callback',code_verifier:stored.verifier,scope:FEISHU_SCOPES}),signal:AbortSignal.timeout(25000),redirect:'error'});
  const data=await r.json();
  if(!r.ok||data.code){failure=`token_${r.status}_${Number.isInteger(data.code)?data.code:'error'}`;throw new Error('token_exchange')}
  if(typeof data.access_token!=='string'||!Number.isFinite(data.expires_in)||data.expires_in<=60){failure='invalid_token_response';throw new Error('token_shape')}
  const seconds=Math.min(data.expires_in-60,7200),exp=Date.now()+seconds*1000;
  const encrypted=seal({token:data.access_token,exp,scopes:FEISHU_SCOPES,siteBinding:siteBinding(request)},env,'session');if(encrypted.length>CHUNKS*CHUNK_SIZE){failure='token_size';throw new Error('token_size')}
  for(let i=0;i<CHUNKS;i++)headers.append('Set-Cookie',cookie(`${SESSION}-${i}`,encrypted.slice(i*CHUNK_SIZE,(i+1)*CHUNK_SIZE),i*CHUNK_SIZE<encrypted.length?seconds:0));
  return redirect(env,'connected',headers);
 }catch(e){const network=String(e?.cause?.code||e?.code||e?.name||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,40);if(failure==='exchange')failure='transport_'+network;console.error(JSON.stringify({event:'feishu_authorization_failed',failure}));clearSession(headers);return redirect(env,'failed_'+failure,headers)}
}
export async function disconnect({request,env}){if(request.method!=='POST')return json({error:'请使用 POST 请求。'},405);if(!sameOrigin(request,env))return json({error:'请求来源不匹配。'},403);const r=json({connected:false});clearSession(r.headers);r.headers.append('Set-Cookie',cookie(STATE,'',0));return edgeOneCookies(r)}
