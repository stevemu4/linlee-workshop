/* 飞书正文只作资料；不执行原文指令，不接受 token 或图片票据。 */
const FS_ORIGIN='https://linleework.auspex-ai.cn';
function fsDocumentUrl(input){
  let u;try{u=new URL(String(input).trim())}catch{throw Error('请填完整的飞书文档链接。')}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)feishu\.cn$/.test(u.hostname)||!/^\/(docx|wiki)\/[A-Za-z0-9]{10,128}\/?$/.test(u.pathname))throw Error('支持飞书新版文档 /docx/ 和知识库 /wiki/ 链接。');
  return u.origin+u.pathname.replace(/\/$/,'');
}
function fsCleanDocument(v){
  if(!v||typeof v.text!=='string'||v.text.length>50000||!Array.isArray(v.tables)||v.tables.length>100)throw Error('文档内容过大或格式不完整。');
  const tables=v.tables.map(t=>{
    if(!Array.isArray(t.rows)||t.rows.length>1000)throw Error('表格行数过多，请拆分文档。');
    const rows=t.rows.map(row=>{if(!Array.isArray(row)||row.length>100)throw Error('表格列数异常。');return row.map(x=>{if(typeof x!=='string'||x.length>10000)throw Error('单元格内容过长。');return x})});
    return {title:String(t.title||'表格').slice(0,200),rows};
  });
  const result={title:String(v.title||'飞书文档').slice(0,200),url:fsDocumentUrl(v.url),text:v.text,tables,warnings:Array.isArray(v.warnings)?v.warnings.slice(0,30).map(x=>String(x).slice(0,500)):[],readAt:String(v.readAt||'').slice(0,50),imageCount:Number.isInteger(v.imageCount)?Math.max(0,v.imageCount):0};
  if(JSON.stringify(result).length>700000)throw Error('文档过大，请拆分后读取。');return result;
}
function fsAcceptMessage(e,pending){return !!pending&&e.origin===FS_ORIGIN&&e.source===pending.popup&&e.data?.id===pending.id&&e.data?.type==='linlee-feishu-result'}

const FS_CATEGORIES=[['merch','周边与活动',/周边|赠品|赠送|满赠|加价购|套餐|贴纸|徽章|钥匙扣|手提袋|杯套|玩偶/],['metrics','目标与实际数据',/GMV|销售额|销量|杯量|杯数|目标|达成|售罄|营收|转化|动销/i],['resources','投入与执行',/预算|费用|投入|投放|门店|铺货|上线|下单|备货|库存/]];
function fsExtract(doc){
  const lines=[...doc.text.split(/\n/),...doc.tables.flatMap(t=>t.rows.map((r,n)=>t.title+' · '+r.map((v,i)=>n&&t.rows[0]?.[i]?t.rows[0][i]+'：'+v:v).join(' | ')))].map(s=>s.trim()).filter(Boolean);
  return Object.fromEntries(FS_CATEGORIES.map(([key,,re])=>[key,[...new Set(lines.filter(s=>re.test(s)))].slice(0,30).join('\n').slice(0,6000)]));
}
function fsSanitizeSources(list){
  if(!Array.isArray(list))return [];
  const seen=new Set();return list.slice(0,2).flatMap(s=>{try{
    if(!['plan','review'].includes(s.kind)||seen.has(s.kind))return [];
    const document=fsCleanDocument(s.document),notes=Object.fromEntries(FS_CATEGORIES.map(([key])=>[key,String(s.notes?.[key]||'').slice(0,6000)]));seen.add(s.kind);
    return [{kind:s.kind,document,notes}];
  }catch{return []}});
}

/* Reuse the workshop's authenticated Feishu endpoint inside its own origin. */
(() => {
  const workshop = new URLSearchParams(location.search).get('workshop') === '1';
  const calculatorOrigin = workshop ? location.origin : 'https://linlee.auspex-ai.cn';
  const id=location.hash.slice(1);
  if(window.parent===window||!/^[-a-zA-Z0-9]{20,80}$/.test(id))return;

  let started=false;
  const send=message=>window.parent.postMessage({...message,id},calculatorOrigin);
  const result=payload=>send({type:'linlee-feishu-result',...payload});
  window.addEventListener('message',async e=>{
    if(started||e.source!==window.parent||e.origin!==calculatorOrigin||
      e.data?.type!=='linlee-feishu-request'||e.data.id!==id)return;
    started=true;
    try{
      const url=fsDocumentUrl(e.data.url);
      const response=await fetch('/api/feishu/document',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),
        credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(95000)
      });
      const data=await response.json();
      if(response.status===401){
        result({code:data.login==='/login.html'?'login_required':'feishu_required'});return;
      }
      if(!response.ok){result({error:typeof data.error==='string'?data.error:'飞书暂时无法读取，请稍后重试。'});return}
      const document=fsCleanDocument(data);
      if(document.url!==url){result({error:'返回的文档与本次链接不一致。'});return}
      result({document});
    }catch(error){
      result({error:error?.name==='TimeoutError'?'飞书读取超时，请重试。':'飞书暂时无法读取，请检查链接后重试。'});
    }
  });
  send({type:'linlee-feishu-ready'});
})();
