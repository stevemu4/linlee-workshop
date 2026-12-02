import {modelFetch} from './https-fetch.mjs';
import {trackModelFetch} from './model-usage.mjs';
import {makePrompt,DOC_SLOTS} from './calculator-prompts.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store'}});
const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const list=v=>Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,500)):[];
export function cleanInput(v){
 if(!v||!['extract','document'].includes(v.mode))throw Error('请选择方案分析或目标文档。');
 if(!Array.isArray(v.sources)||!v.sources.length||v.sources.length>12)throw Error('请提供1至12份资料。');
 let total=0;
 const sources=v.sources.map(s=>{if(typeof s?.text!=='string'||!s.text.trim()||s.text.length>60000)throw Error('单份资料须为1至60,000字。');total+=s.text.length;return {title:str(s.title,120),kind:['last','next','other','plan','review'].includes(s.kind)?s.kind:'other',text:s.text}});
 if(total>90000)throw Error('资料合计超过9万字，请减少资料。');
 const context=v.context;
 if(v.mode==='document'&&(!context||typeof context!=='object'||Array.isArray(context)||JSON.stringify(context).length>20000))throw Error('测算结果无效或过长，请重新测算。');
 return {mode:v.mode,sources,...(v.mode==='document'?{context}:{})};
}
export function cleanResult(v,mode){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('AI返回格式不正确。');
 const common={missing:list(v.missing),conflicts:list(v.conflicts)};
 if(mode==='extract'){
  if(!v.notes||typeof v.notes!=='object')throw Error('AI未返回分析结果。');
  return {...common,notes:Object.fromEntries(['merch','metrics','resources'].map(k=>[k,str(v.notes[k],6000)]))};
 }
 if(!v.fills||typeof v.fills!=='object')throw Error('AI未返回文档内容。');
 const fills=Object.fromEntries(DOC_SLOTS.filter(([id])=>typeof v.fills[id]==='string').map(([id])=>[id,str(v.fills[id],3000)]));
 const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 let phases=Array.isArray(v.phases)?v.phases.filter(p=>p&&date(p.from)&&date(p.to)&&p.to>=p.from).slice(0,8).map(p=>({name:str(p.name,20),from:p.from,to:p.to,content:str(p.content,600),budget:str(p.budget,20)})).sort((a,b)=>a.from.localeCompare(b.from)):[];
 if(phases.some((p,i)=>i&&p.from<=phases[i-1].to)){phases=[];common.conflicts.push('传播阶段日期重叠，未使用阶段数据，请核对。')}
 return {...common,fills,phases};
}
export function createCalculatorHandler({fetcher=modelFetch,now=Date.now,perUser=20,totalLimit=200}={}){
 const counts=new Map(),running=new Set();let start=now(),total=0;
 return async({request,env={},account})=>{
  if(!account?.id)return json({error:'请先登录工作坊。'},401);
  if(request.method!=='POST')return json({error:'请使用POST。'},405);
  if(request.headers.get('origin')!==new URL(env.PUBLIC_SITE_URL||'https://linleework.auspex-ai.cn').origin||!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'请从工作坊分析窗口提交。'},403);
  if(!env.DEEPSEEK_API_KEY)return json({error:'公司AI接口尚未配置。'},503);
  if(Number(request.headers.get('content-length'))>500000)return json({error:'资料过长。'},413);
  let input;
  try{const raw=Buffer.isBuffer(request._rawBodyBuffer)?request._rawBodyBuffer.toString('utf8'):await request.text();if(Buffer.byteLength(raw)>500000)return json({error:'资料过长。'},413);input=cleanInput(JSON.parse(raw))}catch(e){return json({error:e instanceof SyntaxError?'请求格式不正确。':e.message},400)}
  if(now()-start>=3600000){start=now();total=0;counts.clear()}
  const id=account.id;
  if(running.has(id)||total>=totalLimit||(counts.get(id)||0)>=perUser)return json({error:'已有分析在进行或请求较多，请稍后再试。'},429);
  running.add(id);counts.set(id,(counts.get(id)||0)+1);total++;
  let stage='prompt';
  try{
   const prompt=makePrompt(input);stage='request';
   const call=trackModelFetch(fetcher,{env,account,tool:'calculator',operation:input.mode});
   const r=await call(String(env.DEEPSEEK_BASE_URL||'https://api.deepseek.com').replace(/\/$/,'')+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.DEEPSEEK_API_KEY},signal:AbortSignal.timeout(105000),body:JSON.stringify({model:env.DEEPSEEK_MODEL||'deepseek-flash',thinking:{type:'disabled'},temperature:0.2,max_tokens:8000,response_format:{type:'json_object'},messages:[{role:'system',content:prompt.system},{role:'user',content:prompt.user}]})});
   stage='response';if(!r.ok)return json({error:r.status===429?'公司AI接口繁忙，请稍后再试。':'公司AI接口暂时不可用，请联系维护者。'},502);
   const reply=await r.json(),choice=reply?.choices?.[0];stage='content';
   if(choice?.finish_reason!=='stop')return json({error:'AI未完整生成，请减少资料后重试。'},502);
   const text=choice.message?.content;if(typeof text!=='string'||text.length>200000)throw Error('invalid_reply');
   stage='parse';const result=cleanResult(JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')),input.mode);
   return json({result,provider:'DeepSeek',model:env.DEEPSEEK_MODEL||'deepseek-flash'});
  }catch(e){const diagnostic=stage+'-'+String(e?.cause?.code||e?.code||e?.name||'Unknown').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60);console.error(JSON.stringify({event:'calculator_ai_failed',code:diagnostic}));const response=json({error:['AbortError','TimeoutError'].includes(e.name)?'分析已取消或超时，请重试。':'AI结果不完整或连接中断，请重试；原资料未改动。'},502);response.headers.set('X-Calculator-Failure',diagnostic);return response}finally{running.delete(id)}
 };
}
