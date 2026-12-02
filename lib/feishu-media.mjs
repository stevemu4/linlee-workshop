import {createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {getSession,sameOrigin,json} from './feishu-auth.mjs';
import {httpsFetch} from './https-fetch.mjs';
const LIMIT=10*1024*1024;
const owner=token=>createHash('sha256').update(token).digest('hex');
export function mediaTicket(fileToken,session,env){
 const payload=Buffer.from(JSON.stringify({fileToken,owner:owner(session.token),exp:Math.min(session.exp,Date.now()+30*60000)})).toString('base64url');
 return payload+'.'+createHmac('sha256',env.FEISHU_SESSION_SECRET).update('media:'+payload).digest('base64url');
}
export function verifyMediaTicket(ticket,session,env){
 if(typeof ticket!=='string'||ticket.length>1500)return null;
 const [payload,signature,...rest]=ticket.split('.');if(rest.length||!payload||!signature)return null;
 const expected=createHmac('sha256',env.FEISHU_SESSION_SECRET).update('media:'+payload).digest('base64url');
 if(signature.length!==expected.length||!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))return null;
 try{const d=JSON.parse(Buffer.from(payload,'base64url'));return d.exp>Date.now()&&d.owner===owner(session.token)&&/^[A-Za-z0-9]{10,128}$/.test(d.fileToken)?d.fileToken:null}catch{return null}
}
export function imageMime(b){
 if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(['GIF87a','GIF89a'].includes(b.subarray(0,6).toString()))return 'image/gif';
 if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return 'image/webp';
 return null;
}
export function createMediaHandler({fetcher=httpsFetch}={}){
 let windowStart=Date.now();const counts=new Map();
 return async function({request,env}){
  if(request.method!=='POST')return json({error:'请使用 POST 请求。'},405);
  if(!sameOrigin(request,env))return json({error:'请求来源不匹配。'},403);
  const session=getSession(request,env);if(!session)return json({error:'飞书连接已过期，请重新连接后读取方案。'},401);
  try{
   if(Number(request.headers.get('content-length'))>2000)return json({error:'请求过长。'},413);
   const raw=await request.text();if(raw.length>2000)return json({error:'请求过长。'},413);
   let data;try{data=JSON.parse(raw)}catch{return json({error:'请求无效。'},400)}
   const fileToken=verifyMediaTicket(data.ticket,session,env);if(!fileToken)return json({error:'图片读取凭证无效或已过期，请重新读取方案。'},403);
   if(Date.now()-windowStart>3600000){counts.clear();windowStart=Date.now()}
   const key=owner(session.token),used=counts.get(key)||0;if(used>=900)return json({error:'图片读取次数较多，请稍后重试。'},429);counts.set(key,used+1);
   let r=await fetcher('https://open.feishu.cn/open-apis/drive/v1/medias/'+fileToken+'/download',{headers:{Authorization:'Bearer '+session.token},signal:AbortSignal.timeout(35000),redirect:'error',maxResponseBytes:LIMIT});
   for(let redirects=0;[301,302,303,307,308].includes(r.status)&&redirects<3;redirects++){
    const location=r.headers.get('location');let target;try{target=new URL(location)}catch{return json({error:'飞书图片下载地址异常。'},502)}
    if(target.protocol!=='https:'||target.username||target.password||target.port||!/(^|\.)(feishu\.cn|feishucdn\.com|larksuitecdn\.com)$/.test(target.hostname))return json({error:'飞书图片下载域名不受支持。'},502);
    r=await fetcher(target.href,{signal:AbortSignal.timeout(25000),redirect:'error',maxResponseBytes:LIMIT});
   }
   if(!r.ok){let detail;try{detail=await r.json()}catch{}const code=Number.isInteger(detail?.code)?detail.code:0;return json({error:r.status===429?'飞书图片读取较频繁，请稍后重试。':`飞书未允许下载这张图片，请检查素材只读授权和原文下载权限（${r.status}/${code}）。`,kind:r.status===401||r.status===403?'permission':'upstream'},r.status===429?429:403)}
   const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>LIMIT)return json({error:'图片超过 10 MB，未自动导入。'},413);
   const mime=imageMime(bytes);if(!mime)return json({error:'素材不是支持的 PNG、JPEG、WebP 或 GIF 图片。'},415);
   return new Response(bytes,{headers:{'Content-Type':mime,'Content-Length':String(bytes.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }catch(e){return json({error:e?.code==='RESPONSE_TOO_LARGE'?'图片超过 10 MB，未自动导入。':'图片读取暂时失败，请重新读取方案重试。'},e?.code==='RESPONSE_TOO_LARGE'?413:502)}
 };
}
