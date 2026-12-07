import {randomUUID} from 'node:crypto';
import {accountSession,accountStore} from '../lib/account-auth.mjs';
import {httpsFetch} from '../lib/https-fetch.mjs';
import {beijingDay} from '../lib/model-usage.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const problem=(error,status)=>json({error},status);
const uuid=/^[a-f0-9-]{36}$/;
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
export function createStudioApi({session=accountSession,transport=httpsFetch}={}){
  const running=new Set();
  return async ({request,env})=>{
    const login=await session(request,{env});
    if(!login?.user?.id)return problem('请先登录工作坊。',401);
    const user=login.user, studio=env.STUDIO_STORE, query=new URL(request.url).searchParams;
    const guest=!!env.STUDIO_DEMO_USER && user.id===env.STUDIO_DEMO_USER;
    if(request.method==='GET'){
      if(query.has('image')){
        const id=query.get('image'),bytes=!guest&&uuid.test(id)&&studio?.image(id,user.id);
        return bytes?new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}):problem('图片不存在。',404);
      }
      const c=!guest&&studio?.describe();
      return json(c?{enabled:c.enabled,revision:c.revision,sol:c.sol,astra:c.astra}:{enabled:false,revision:'demo'});
    }
    if(request.method!=='POST')return problem('请求方式不支持。',405);
    if(guest||request.headers.get('origin')!==new URL(env.PUBLIC_SITE_URL).origin||!request.headers.get('content-type')?.startsWith('application/json'))return problem('请从已登录的工作坊提交。',403);
    const c=studio?.read();
    if(!c?.enabled)return problem('创作室 API 已关闭，请刷新后继续。',409);
    const input=await request.json().catch(()=>null);
    if(input?.revision!==c.revision)return problem('接口配置已变更，请确认新的模型设置后再发送。',409);
    const {prompt,model,effort,output,parent}=input;
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>4000||!['gpt-6.2-sol','gpt-6.2-astra'].includes(model)||!['low','medium','high','xhigh','max'].includes(effort)||!['auto','text','image'].includes(output))return problem('创作请求无效。',400);
    const previous=parent&&typeof parent==='string'&&uuid.test(parent)&&studio.parent(parent,user.id,c.revision);
    if(parent&&!previous?.response)return problem('此前的对话上下文不可用，请重新开始。',409);
    if(running.has(user.id))return problem('上一条消息仍在生成。',429);
    const actualModel=model==='gpt-6.2-sol'?c.sol:c.astra;
    const args={model:actualModel,input:prompt,store:true,reasoning:{effort}};
    if(previous)args.previous_response_id=previous.response;
    if(output!=='text')args.tools=[{type:'image_generation',model:c.imageModel,output_format:'png'}];
    if(output==='image')args.tool_choice={type:'image_generation'};
    const at=Date.now(),day=beijingDay(at),ledger=accountStore(env),ledgerKey='usage/'+day+'/'+at+'-'+randomUUID();
    const event={at,day,tool:'studio',operation:output,accountId:user.id,accountName:user.name,model:actualModel,effort,imageModel:c.imageModel,images:0,durationMs:0,input:null,output:null,costMicros:null,outcome:'pending'};
    running.add(user.id);
    let recorded=false;
    try{
      await ledger.setJSON(ledgerKey,event,{onlyIfNew:true});recorded=true;
      event.outcome='network-error';
      const response=await transport(c.baseUrl+'/responses',{method:'POST',headers:{Authorization:'Bearer '+c.key,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(120000),maxResponseBytes:48*1024*1024});
      event.outcome='http-error';
      if(!response.ok)return problem('供应商返回 HTTP '+response.status+'。请检查接口地址、Key、模型权限和额度。',502);
      const data=await response.json();
      event.input=count(data.usage?.input_tokens);event.output=count(data.usage?.output_tokens);
      const items=Array.isArray(data.output)?data.output:[];
      const pngs=items.filter(item=>item.type==='image_generation_call'&&typeof item.result==='string').map(item=>Buffer.from(item.result,'base64')).filter(bytes=>bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a');
      event.images=pngs.length;
      if(pngs.length)event.operation='image';
      const reply=items.flatMap(item=>item.type==='message'&&Array.isArray(item.content)?item.content.map(part=>part.text||part.refusal||''):[]).filter(s=>typeof s==='string').join('\n');
      if(data.status==='failed'||data.status==='incomplete'||(!reply&&!pngs.length)||(output==='image'&&!pngs.length))return problem('供应商未返回完整的所需内容，请检查模型与图像工具支持情况。',502);
      const turn=studio.saveTurn(user.id,c.revision,typeof data.id==='string'?data.id:null,pngs);
      event.outcome='response';
      return json({reply,actualModel,turnId:turn.id,images:turn.imageIds,revision:c.revision});
    }catch{return problem(recorded?'请求未完成，请检查供应商连接或服务端存储。':'用量台账暂时不可写，请稍后重试。',503)}
    finally{try{if(recorded)await ledger.setJSON(ledgerKey,{...event,durationMs:Date.now()-at})}finally{running.delete(user.id)}}
  };
}
