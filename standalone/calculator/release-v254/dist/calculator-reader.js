/* Only the exact, user-opened calculator window receives sanitized document data. */
const requestId=location.hash.slice(1),allowedOrigins=new Set([location.origin,'https://linlee.auspex-ai.cn','https://linleework.auspex-ai.cn']);
let request=null,connected=false,busy=false,finished=false;
const el=id=>document.getElementById(id),status=s=>{el('status').textContent=s};
function buttons(){el('connect').disabled=!request||busy||finished;el('check').disabled=!request||busy||finished;el('read').disabled=!request||!connected||busy||finished}
async function api(path,options={}){
  const r=await fetch('/api/feishu/'+path,{cache:'no-store',credentials:'same-origin',...options,signal:AbortSignal.timeout(path==='document'?95000:20000)});
  const data=await r.json().catch(()=>({error:'登录可能已过期，请登录工作坊后从测算台重新读取。'}));
  if(!r.ok||r.redirected)throw Error(data.error||'读取失败，请重试。');return data;
}
async function check(){
  if(!request||busy||finished)return;busy=true;buttons();
  try{const data=await api('session');connected=!!data.connected;status(connected?'已连接飞书，可以读取。':data.configured?'请先连接飞书。':'飞书读取尚未配置，请联系维护者。')}
  catch(e){connected=false;status(e.message)}finally{busy=false;buttons()}
}
window.addEventListener('message',e=>{
  if(request||finished||!opener||e.source!==opener||!allowedOrigins.has(e.origin)||!/^[-a-zA-Z0-9]{20,80}$/.test(requestId)||e.data?.type!=='linlee-feishu-request'||e.data?.id!==requestId)return;
  try{request={source:e.source,origin:e.origin,id:requestId,url:fsDocumentUrl(e.data.url)};el('url').textContent=request.url;buttons();check()}catch(e){status(e.message)}
});
el('check').onclick=check;
el('connect').onclick=async()=>{
  if(!request||busy||finished)return;
  const auth=window.open('about:blank','_blank');if(!auth){status('请允许弹窗后再连接飞书。');return}
  auth.opener=null;busy=true;buttons();
  try{const data=await api('login',{method:'POST'});const u=new URL(data.url);if(u.protocol!=='https:'||!/(^|\.)feishu\.cn$/.test(u.hostname))throw Error('授权链接异常。');auth.location.href=u.href;status('请在授权窗口完成连接，再回来点击“重新检查连接”。')}
  catch(e){auth.close();status(e.message)}finally{busy=false;buttons()}
};
el('read').onclick=async()=>{
  if(!request||!connected||busy||finished)return;busy=true;buttons();status('正在读取正文和表格…');
  try{const data=await api('document',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:request.url})});const doc=fsCleanDocument(data);
    if(doc.url!==request.url)throw Error('返回链接与请求不一致。');if(request.source.closed)throw Error('测算台窗口已关闭，请重新打开。');
    request.source.postMessage({type:'linlee-feishu-result',id:request.id,document:doc},request.origin);finished=true;status('已返回测算台，请回去核对并保存。可以关闭此窗口。');
  }catch(e){status(e.message)}finally{busy=false;buttons()}
};
