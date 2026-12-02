import {createHash} from 'node:crypto';
import {handleGenerate} from './generate.mjs';
import {modelFetch} from './https-fetch.mjs';
import {trackModelFetch} from './model-usage.mjs';

// A bounded, per-process guard for the public model endpoint. It is not an
// account quota: counters reset on cold starts and are independent per instance.
export function createPublicHandler({generate=handleGenerate,now=Date.now}={}) {
  let windowStart=now(), total=0;
  const clients=new Map();
  return async function({request,env,clientIp,account}) {
    const reply=(error,status)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
    if(request.method!=='POST')return reply('请使用 POST 请求。',405);
    const origin=request.headers.get('origin');
    // EdgeOne forwards to an internal cloud-function URL. Compare with the
    // configured public URLs, not that internal host.
    const allowedOrigins=String(env.PUBLIC_ORIGINS||new URL(request.url).origin).split(',').map(x=>x.trim()).filter(Boolean);
    if(origin && !allowedOrigins.includes(origin))return reply('请求来源不匹配。',403);
    if(!env.DEEPSEEK_API_KEY)return reply('生成服务尚未配置。已保存的内容仍可编辑并导出 PPT。',503);
    if(Number(request.headers.get('content-length'))>350000)return reply('资料过长，请控制在 5 万字以内。',413);
    let body;
    try {
      const raw=await request.text();
      if(raw.length>350000)return reply('资料过长，请控制在 5 万字以内。',413);
      body=JSON.parse(raw);
    } catch {return reply('请求内容无效。',400)}
    if(typeof body?.source!=='string'||body.source.trim().length<20||body.source.length>50000)return reply('请提供 20–50,000 字项目资料。',400);
    if(now()-windowStart>=3600000){windowStart=now();total=0;clients.clear()}
    // Use the platform supplied address, never caller-controlled forwarding headers.
    const clientKey=createHash('sha256').update(String(clientIp||'unknown')).digest('hex');
    const used=clients.get(clientKey)||0;
    if(used>=12||total>=100)return reply('生成请求较多，请稍后再试；已保存内容仍可编辑和下载。',429);
    clients.set(clientKey,used+1);total++;
    const fetcher=trackModelFetch(modelFetch,{env,account,tool:'briefing',operation:'generate'});
    return generate(new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(body)}),env,{clientKey,allowedOrigins,fetcher});
  };
}
