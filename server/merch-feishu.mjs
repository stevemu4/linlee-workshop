import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,unlink,stat,open} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {calculate,approval} from '../public/merch/core.mjs';
import {buildWorkbook} from '../public/merch/excel.mjs';

const api='https://open.feishu.cn/open-apis';
const fail=(status,message)=>Object.assign(Error(message),{status});
const digest=value=>createHash('sha256').update(value).digest('hex');
const jsonHeaders={'Content-Type':'application/json; charset=utf-8'};
const response=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function readJson(request) {
  const sizeLimit=1024*1024;
  if(Number(request.headers.get('content-length')||0)>sizeLimit)throw fail(413,'图片较多，发送内容超过工作坊的 1 MiB 限额；可导出 Excel 并贴入飞书。');
  const bytes=request._rawBodyBuffer||Buffer.from(await request.arrayBuffer());
  if(bytes.length>sizeLimit)throw fail(413,'图片较多，请导出 Excel 并贴入飞书。');
  try{return JSON.parse(bytes.toString('utf8'));}catch{throw fail(400,'请求内容无效');}
}
async function recordAt(path) {
  try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function persist(path,data) {
  const tmp=path+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(data),{mode:0o600});await rename(tmp,path);
}
async function lock(path) {
  try{return await open(path,'wx',0o600);}catch(e){
    if(e.code!=='EEXIST')throw e;
    // A worker can make at most four 15s calls while holding this lock.
    const s=await stat(path).catch(()=>null);
    if(s && Date.now()-s.mtimeMs>180000){await unlink(path).catch(()=>{});try{return await open(path,'wx',0o600);}catch{}}
    throw fail(409,'这版方案正在发送，请稍后在同一页面重试。');
  }
}
function validated(plan) {
  try{
    if(!plan || plan.version!==1 || !Array.isArray(plan.items) || plan.items.length>300 || typeof plan.name!=='string' || plan.name.length>240)throw Error('项目格式无效');
    for(const k of ['id','grade','date','area','greeting','note','layout'])if(typeof plan[k]!=='string')throw Error('项目字段缺失');
    for(const s of plan.items){
      for(const k of ['id','name','short','image','note','siteLabel','band'])if(typeof s[k]!=='string')throw Error('周边字段缺失');
      if(!Array.isArray(s.claims)||s.claims.length>200||!Array.isArray(s.boxes)||s.boxes.length!==4)throw Error('周边分配无效');
      if(s.image && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s.image))throw Error('周边图片格式无效');
      if(s.variants && (!Array.isArray(s.variants)||s.variants.length>200))throw Error('混装款式无效');
    }
    const r=calculate(plan);if(!r.valid)throw Error(r.errors[0]);return r;
  }catch(e){throw fail(400,e.message||'方案格式无效');}
}
function createSender(env,fetchImpl) {
  const stateDir=env.MERCH_FEISHU_STATE_DIR || (env.ACCOUNT_STORE_SQLITE && join(dirname(env.ACCOUNT_STORE_SQLITE),'merch-feishu-receipts'));
  const appId=env.MERCH_FEISHU_APP_ID,secret=env.MERCH_FEISHU_APP_SECRET,chat=env.MERCH_FEISHU_CHAT_ID;
  const label=env.MERCH_FEISHU_CHAT_NAME,origin=env.PUBLIC_SITE_URL && new URL(env.PUBLIC_SITE_URL).origin;
  const enabled=Boolean(appId && secret && chat && label && origin && stateDir);
  const mentions=JSON.parse(env.MERCH_FEISHU_MENTIONS||'[]');
  if(!Array.isArray(mentions)||mentions.some(x=>!/^ou_[A-Za-z0-9]+$/.test(x.id)||!x.name))throw Error('核对 MERCH_FEISHU_MENTIONS');
  let token='',expires=0;
  async function call(path,init) {
    let resp,data;try{resp=await fetchImpl(api+path,{...init,signal:AbortSignal.timeout(15000)});data=await resp.json();}catch{throw fail(502,'飞书响应未确认。请使用本页的同一笔发送重试。');}
    if(!resp.ok || data.code!==0){
      if([99991663,99991668,99991671].includes(data.code)){token='';expires=0;}
      throw fail(502,'飞书未接受请求（'+(Number(data.code)||resp.status)+'），请检查机器人权限或稍后重试。');
    }return data;
  }
  async function access(){
    if(token&&Date.now()<expires)return token;
    const r=await call('/auth/v3/tenant_access_token/internal',{method:'POST',headers:jsonHeaders,body:JSON.stringify({app_id:appId,app_secret:secret})});
    if(!r.tenant_access_token)throw fail(502,'飞书未返回应用凭证');token=r.tenant_access_token;expires=Date.now()+Math.max(0,(r.expire||7200)-120)*1000;return token;
  }
  async function deliver(id,actor,plan,r){
    const key=digest(actor+'\0'+id), hash=digest(chat+'\0'+JSON.stringify(plan)), path=join(stateDir,key+'.json'), lockpath=path+'.lock';
    const text=approval(plan,r);
    const content=text.split('\n').map(line=>[{tag:'text',text:line||' ',...(/^([一二]、)/.test(line)?{style:['bold']}: {})}]);
    if(mentions.length)content.unshift(mentions.map(m=>({tag:'at',user_id:m.id,user_name:m.name})));
    const post=JSON.stringify({zh_cn:{title:plan.name+'｜周边大货确认',content}});
    if(Buffer.byteLength(post)>48000)throw fail(413,'当前话术超出单条消息长度，请缩短补充说明或复制后分段发送。');
    let workbook;try{workbook=buildWorkbook(plan,r);}catch{throw fail(400,'无法生成大货表，请检查商品图和项目字段。');}
    await mkdir(stateDir,{recursive:true,mode:0o700});const lease=await lock(lockpath);
    try{
      const ledger=await recordAt(path)||{hash,started:Date.now()};
      if(ledger.hash!==hash)throw fail(409,'同一发送编号对应的方案或群已改变，请重新保存方案后发送。');
      if(ledger.postId&&ledger.fileId)return {postId:ledger.postId,fileId:ledger.fileId};
      const auth={Authorization:'Bearer '+await access()};
      if(!ledger.fileKey) {
        const name=(plan.date+'-'+plan.name).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,100)+'-周边大货表.xlsx';
        const form=new FormData();form.append('file_type','stream');form.append('file_name',name);form.append('file',workbook,name);
        ledger.fileKey=(await call('/im/v1/files',{method:'POST',headers:auth,body:form})).data?.file_key;
        if(!ledger.fileKey)throw fail(502,'飞书未返回文件标识');await persist(path,ledger);
      }
      async function sendStep(stage,type,body) {
        const field=stage+'Id',attempt=stage+'At';if(ledger[field])return;
        if(ledger[attempt] && Date.now()-ledger[attempt]>55*60000)throw fail(409,'此前发送结果待核对，已超出去重时间。请先核对群内的消息及附件。');
        if(!ledger[attempt]){ledger[attempt]=Date.now();await persist(path,ledger);}
        const payload={receive_id:chat,msg_type:type,content:body,uuid:digest(key+'-'+stage).slice(0,32)};
        const rsp=await call('/im/v1/messages?receive_id_type=chat_id',{method:'POST',headers:{...auth,...jsonHeaders},body:JSON.stringify(payload)});
        if(!rsp.data?.message_id)throw fail(502,'飞书没有返回消息编号，发送结果尚未确认。');
        ledger[field]=rsp.data.message_id;await persist(path,ledger);
      }
      await sendStep('post','post',post);
      try{await sendStep('file','file',JSON.stringify({file_key:ledger.fileKey}));}
      catch(e){throw fail(e.status||502,'话术已发送，Excel 尚待确认。'+e.message);}
      return {postId:ledger.postId,fileId:ledger.fileId};
    }finally{await lease.close();await unlink(lockpath).catch(()=>{});}
  }
  return async function merchFeishu(request,actorId){
    if(request.method==='GET')return response(200,{enabled,...(enabled?{label,mentions:mentions.map(m=>m.name)}:{})});
    if(request.method!=='POST')throw fail(405,'不支持该请求方法');
    if(!enabled)throw fail(503,'尚未配置飞书群发送');
    if(request.headers.get('origin')!==origin)throw fail(403,'请求来源不匹配');
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))throw fail(415,'需要 JSON 请求');
    const body=await readJson(request);
    if(!/^[A-Za-z0-9-]{12,72}$/.test(body?.requestId||''))throw fail(400,'发送编号无效');
    const r=validated(body.plan);
    return response(200,{ok:true,...await deliver(body.requestId,String(actorId),body.plan,r)});
  };
}

// The existing workshop account middleware authenticates first. The same account
// header, membership lookup and administrator list are used by /api/team.
export function createMerchEndpoint({requireWorkshop,adminIds,fetchImpl=fetch}) {
  const services=new WeakMap();
  return requireWorkshop(async({request,env,account})=>{
    try{
      if(!account?.id || request.headers.get('X-Workshop-Account')!==account.id)throw fail(403,'账号已切换，请从工作坊重新进入。');
      if(!env.CAMPAIGN_STORE)throw fail(503,'团队成员库暂时不可用');
      if(!env.CAMPAIGN_STORE.member(account.id) && !adminIds(env).has(account.id))throw fail(403,'需要工作坊营销部权限');
      if(!services.has(env))services.set(env,createSender(env,fetchImpl));
      return await services.get(env)(request,account.id);
    }catch(e){return response(e.status||500,{ok:false,message:e.status?e.message:'发送状态未确认，请核对后重试。'});}
  });
}
