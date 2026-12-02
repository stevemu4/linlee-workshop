import {getSession,sameOrigin,json} from './feishu-auth.mjs';
import {createHash} from 'node:crypto';
import {mediaTicket} from './feishu-media.mjs';
import {readEmbeddedSheet} from './feishu-sheets.mjs';
import {httpsFetch} from './https-fetch.mjs';

export class DocumentError extends Error{constructor(message,status=400){super(message);this.status=status}}
export function parseFeishuUrl(input){
 let u;try{u=new URL(String(input).trim())}catch{throw new DocumentError('请粘贴完整的飞书文档链接。')}
 const match=u.pathname.match(/^\/(docx|wiki)\/([A-Za-z0-9]{10,128})\/?$/);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)feishu\.cn$/.test(u.hostname)||!match)throw new DocumentError('目前支持飞书新版文档 /docx/ 和知识库 /wiki/ 链接。请复制文档地址栏的链接。');
 return {kind:match[1],token:match[2],url:`${u.origin}/${match[1]}/${match[2]}`};
}
// 文中引用的其他飞书文档（@文档 或超链接），用于「一键读取关联文档」。
export function linkedDocument(element){
 const raw=element?.mention_doc?.url||element?.text_run?.text_element_style?.link?.url;if(!raw)return null;
 let url;try{url=decodeURIComponent(String(raw))}catch{url=String(raw)}
 try{const ref=parseFeishuUrl(url);return {url:ref.url,token:ref.token,title:String(element.mention_doc?.title||element.text_run?.content||'关联文档').trim().slice(0,120)}}catch{return null}
}
const bodyKeys=['text','heading1','heading2','heading3','heading4','heading5','heading6','heading7','heading8','heading9','bullet','ordered','code','quote','todo','equation','callout'];
export function renderDocument(blocks,documentId,{embedded=new Map()}={}){
 const byId=new Map(blocks.map(b=>[b.block_id,b])),seen=new Set(),warnings=new Set(),assets=[],tables=[],sourceBlocks=[],embeddedRefs=[],links=new Map();let imageCount=0,section='方案资料';
 const rich=b=>{const body=bodyKeys.map(k=>b?.[k]).find(Boolean);return (body?.elements||[]).map(e=>{const link=linkedDocument(e);if(link&&link.token!==documentId&&!links.has(link.url))links.set(link.url,{...link,section});return e.text_run?.content||e.equation?.content||e.mention_doc?.title||(e.mention_user?'[提及成员]':'')}).join('')};
 const asset=(fileToken,context)=>{
  if(!/^[A-Za-z0-9]{10,128}$/.test(fileToken||'')){warnings.add('一张图片的素材标识无效，未导入。');return ''}
  let entry=assets.find(x=>x.fileToken===fileToken);
  if(!entry){entry={id:'img-'+createHash('sha256').update(documentId+':'+fileToken).digest('hex').slice(0,16),fileToken,context:String(context||section).slice(0,500),section};assets.push(entry)}
  imageCount++;return entry.id;
 };
 const recordTable=(id,title,rows,kind='table',merges=[])=>{const table={id,title,rows,kind,merges};tables.push(table);sourceBlocks.push({type:'table',tableId:id,title});return '[表格：'+title+']\n'+rows.map(r=>'| '+r.map(x=>x.replace(/\n+/g,' / ').replace(/\|/g,'／')).join(' | ')+' |').join('\n')+'\n[/表格]'};
 function walk(id,depth=0,context='',insideTable=false){
  if(depth>40){warnings.add('文档嵌套层级过深，部分内容未读取。');return ''}
  const b=byId.get(id);if(!b||seen.has(id))return '';seen.add(id);
  if(b.table){
   const cells=b.table.cells||b.children||[],cols=b.table.property?.column_size;
   if(!Number.isInteger(cols)||cols<1||cols>100){warnings.add('一处表格结构无法完整识别，请核对原文。');return cells.map(c=>walk(c,depth+1,context,true)).filter(Boolean).join('\n')}
   const cellLabel=cellId=>{const c=byId.get(cellId);return [rich(c),...(c?.children||[]).map(child=>rich(byId.get(child)))].filter(Boolean).join(' ')};
   const values=cells.map((c,i)=>{const rowStart=Math.floor(i/cols)*cols,rowLabels=cells.slice(rowStart,rowStart+cols).map(cellLabel).filter(Boolean).join(' / ');const previous=i>=cols?cellLabel(cells[i-cols]):'';return walk(c,depth+1,[section,rowLabels,previous].filter(Boolean).join(' · '),true).trim()});
   const rows=[];for(let i=0;i<values.length;i+=cols)rows.push(values.slice(i,i+cols));
   for(const [i,merge] of (b.table.property?.merge_info||[]).entries()){const row=Math.floor(i/cols),col=i%cols;if(!rows[row]?.[col])continue;for(let y=row;y<Math.min(rows.length,row+(merge.row_span||1));y++)for(let x=col;x<Math.min(cols,col+(merge.col_span||1));x++)if(!rows[y][x])rows[y][x]=rows[row][col]}
   return recordTable('table-'+id,section,rows,'table',b.table.property?.merge_info||[]);
  }
  if(b.image){const imageId=asset(b.image.token,context||section);if(!insideTable&&imageId)sourceBlocks.push({type:'image',assetId:imageId,title:context||section});return imageId?'[图片:'+imageId+'；'+(context||section).slice(0,140)+']':'[图片读取失败]'}
  if(b.sheet){
   embeddedRefs.push(b);const sheet=embedded.get(id);
   if(!sheet){warnings.add('内嵌电子表格尚未展开。');return '[内嵌电子表格：'+section+'，待展开]'}
   if(sheet.error){warnings.add(sheet.error);sourceBlocks.push({type:'text',text:sheet.error,title:section});return '['+sheet.error+']'}
   const replaceImages=v=>v.replace(/\[表格图片:([A-Za-z0-9]+)\]/g,(_,token)=>'[图片:'+asset(token,section+' · '+(sheet.images.find(x=>x.fileToken===token)?.context||sheet.title))+']');
   const rendered=recordTable('sheet-'+id,section+' · '+sheet.title,sheet.rows.map(r=>r.map(replaceImages)),'sheet',sheet.merges);
   if(sheet.imageWarning)warnings.add(sheet.imageWarning);
   for(const img of sheet.images.filter(x=>x.floating)){const imageId=asset(img.fileToken,section+' · '+img.context);if(imageId)sourceBlocks.push({type:'image',assetId:imageId,title:img.context})}
   return rendered;
  }
  if(b.bitable||b.file||b.iframe||b.mindnote||b.diagram){const message='原文含'+(b.bitable?'多维表格':b.file?'附件':b.diagram?'图表':'其他嵌入资料')+'，当前未展开，请核对原文。';warnings.add(message);if(!insideTable)sourceBlocks.push({type:'text',text:message,title:section});return '['+message+']'}
  const own=rich(b),isHeading=Object.keys(b).some(k=>/^heading[1-9]$/.test(k));
  if(!insideTable&&own&&(isHeading||own.length<36&&!b.bullet&&!b.ordered))section=own;
  const prefix=b.bullet?'• ':b.ordered?'1. ':b.todo?(b.todo.style?.done?'☑ ':'☐ '):'';
  if(own&&!insideTable)sourceBlocks.push({type:'text',text:prefix+own,title:section});
  let prior=context;const children=(b.children||[]).map(c=>{const child=byId.get(c);const result=walk(c,depth+1,prior,insideTable);if(rich(child))prior=section+' · '+rich(child).slice(0,240);return result}).filter(Boolean).join('\n');
  return [own?prefix+own:'',children].filter(Boolean).join('\n');
 }
 const root=byId.has(documentId)?documentId:blocks.find(b=>b.block_type===1)?.block_id;
 const text=root?walk(root):blocks.filter(b=>!byId.has(b.parent_id)).map(b=>walk(b.block_id)).filter(Boolean).join('\n');
 if(!text.trim())throw new DocumentError('文档读取成功，但没有可提取的内容。');
 if(assets.length>150)throw new DocumentError('方案超过 150 张图片，请拆分文档后读取。',413);
 return {text:text.trim(),warnings:[...warnings],tableCount:tables.length,imageCount,blockCount:blocks.length,assets,tables,sourceBlocks,embeddedRefs,links:[...links.values()].slice(0,30).map(({token,...x})=>x)};
}
export async function readFeishuDocument(link,accessToken,{fetcher=httpsFetch,signal=AbortSignal.timeout(80000)}={}){
 const ref=parseFeishuUrl(link);
 async function api(path){
  const r=await fetcher('https://open.feishu.cn/open-apis'+path,{headers:{Authorization:`Bearer ${accessToken}`},redirect:'error',signal});
  if(r.status===429)throw new DocumentError('飞书读取较频繁，请稍后重试。',429);
  if(r.status>=500)throw new DocumentError('飞书服务暂时不可用，请稍后重试。',502);
  let d;try{d=await r.json()}catch{throw new DocumentError('飞书返回内容异常，请稍后重试。',502)}
  if(!r.ok||d.code){if(r.status===401||[99991663,99991664,99991668].includes(d.code))throw new DocumentError('飞书授权已失效，请重新连接飞书。',401);throw new DocumentError('飞书未允许读取这份文档。请确认当前账号有阅读权限，且文档允许应用读取；也可以重新授权后再试。',403)}
  return d.data;
 }
 let documentId=ref.token,title='';
 if(ref.kind==='wiki'){const {node}=await api('/wiki/v2/spaces/get_node?token='+encodeURIComponent(ref.token));if(node?.obj_type!=='docx')throw new DocumentError('这个知识库节点不是新版文档。请打开方案正文后复制新版文档链接。');documentId=node.obj_token;title=node.title||''}
 if(!/^[A-Za-z0-9]{10,128}$/.test(documentId))throw new DocumentError('飞书未返回有效的文档标识。',502);
 const info=await api(`/docx/v1/documents/${documentId}`);title=info?.document?.title||title||'飞书方案';
 const revision=info?.document?.revision_id;
 let pageToken='',blocks=[];const cursors=new Set();
 do{
  const query=new URLSearchParams({page_size:'500',document_revision_id:Number.isInteger(revision)?String(revision):'-1'});if(pageToken)query.set('page_token',pageToken);
  const d=await api(`/docx/v1/documents/${documentId}/blocks?${query}`);blocks.push(...(d.items||[]));
  if(blocks.length>5000)throw new DocumentError('方案超过 5,000 个内容块，请拆分后读取。',413);
  pageToken=d.has_more?d.page_token:'';
  if(d.has_more&&(!pageToken||cursors.has(pageToken)))throw new DocumentError('飞书分页读取异常，请稍后重试。',502);if(pageToken)cursors.add(pageToken);
 }while(pageToken);
 const preliminary=renderDocument(blocks,documentId),embedded=new Map();
 if(preliminary.embeddedRefs.length>12)throw new DocumentError('方案包含超过 12 个内嵌电子表格，请拆分后读取。',413);
 for(const block of preliminary.embeddedRefs){try{embedded.set(block.block_id,await readEmbeddedSheet(block,api))}catch(e){if(e?.name==='TimeoutError'||e?.name==='AbortError')throw e;embedded.set(block.block_id,{error:e instanceof DocumentError?'一份内嵌电子表格未获准读取，请连接飞书并授权查看电子表格后重试。':String(e.message||'内嵌电子表格读取失败')})}}
 const result=renderDocument(blocks,documentId,{embedded});delete result.embeddedRefs;
 result.links=(result.links||[]).filter(x=>x.url!==ref.url);
 result.embeddedTableCount=result.tables.filter(x=>x.kind==='sheet').length;
 result.failedEmbeddedCount=[...embedded.values()].filter(x=>x.error).length;
 if(result.text.length>50000)throw new DocumentError('方案正文超过 50,000 字，请拆分或精简后再读取。',413);
 return {title,...result,url:ref.url,readAt:new Date().toISOString(),revision};
}
export function createDocumentHandler({reader=readFeishuDocument,now=Date.now}={}){
 const counts=new Map();let start=now();
 return async function({request,env,clientIp}){
  if(request.method!=='POST')return json({error:'请使用 POST 请求。'},405);
  if(!sameOrigin(request,env))return json({error:'请求来源不匹配。'},403);
  const session=getSession(request,env);if(!session)return json({error:'请先连接飞书，再读取你有权限的方案。'},401);
  if(now()-start>=3600000){counts.clear();start=now()}
  const key=String(clientIp||'unknown'),used=counts.get(key)||0;if(used>=30)return json({error:'读取次数较多，请稍后再试。'},429);
  counts.set(key,used+1);
  try{
   if(Number(request.headers.get('content-length'))>4096)throw new DocumentError('链接过长。',413);
   const raw=await request.text();if(raw.length>4096)throw new DocumentError('链接过长。',413);
   let body;try{body=JSON.parse(raw)}catch{throw new DocumentError('请求内容无效。')}
   const result=await reader(body.url,session.token);
   result.assets=(result.assets||[]).map(({fileToken,...asset})=>({...asset,ticket:mediaTicket(fileToken,session,env)}));
   return json(result);
  }catch(e){if(e instanceof DocumentError)return json({error:e.message},e.status);return json({error:e.name==='TimeoutError'?'读取超时，原有资料未改动，请重试。':'飞书连接暂时中断，原有资料未改动，请稍后再试。'},502)}
 };
}
