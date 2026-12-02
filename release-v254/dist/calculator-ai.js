const id=location.hash.slice(1),origins=new Set([location.origin,'https://linlee.auspex-ai.cn','https://linleework.auspex-ai.cn']);
const el=id=>document.getElementById(id),status=s=>{el('status').textContent=s};
let peer=null,ready=false,busy=false,done=false,controller=null;
function post(type,data={}){if(peer&&!peer.source.closed)peer.source.postMessage({type,id,...data},peer.origin)}
async function check(){
 if(busy||done)return;el('check').disabled=true;
 try{const r=await fetch('/api/auth/session',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(20000)}),d=await r.json();if(!r.ok)throw Error('登录检查失败，请重试。');ready=!!d.user;el('loginBox').hidden=ready;status(ready?'已登录，等待测算台资料。':'请先登录工作坊账号，回来点击“检查登录并继续”。');if(ready&&peer)post('linlee-ai-ready')}
 catch{ready=false;status('登录检查失败，请检查网络后重试。')}finally{el('check').disabled=false}
}
window.addEventListener('message',async e=>{
 if(done||!opener||e.source!==opener||!origins.has(e.origin)||!/^[-a-zA-Z0-9]{20,80}$/.test(id)||e.data?.id!==id)return;
 if(!peer){if(e.data.type!=='linlee-ai-hello')return;peer={source:e.source,origin:e.origin};el('summary').textContent='已连接测算台。';check();return}
 if(e.origin!==peer.origin)return;
 if(e.data.type==='linlee-ai-cancel'){controller?.abort();done=true;status('已取消，原资料未改动。');return}
 if(e.data.type==='linlee-ai-hello'){if(ready&&!busy)post('linlee-ai-ready');return}
 if(e.data.type!=='linlee-ai-request'||!ready||busy)return;
 busy=true;el('check').disabled=true;controller=new AbortController();const timer=setTimeout(()=>controller.abort(),115000);
 status('DeepSeek 正在分析，通常需要一两分钟…');
 try{const r=await fetch('/api/calculator/generate',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(e.data.payload),signal:controller.signal}),d=await r.json();if(!r.ok)throw Error(d.error||'分析失败，请重试。');if(done)return;post('linlee-ai-result',{result:d.result,provider:d.provider,model:d.model});done=true;status('分析完成，结果已返回测算台。可以关闭此窗口。')}
 catch(e){if(!done){post('linlee-ai-result',{error:e.name==='AbortError'?'分析已取消或超时。':e.message});done=true;status(e.name==='AbortError'?'分析已取消或超时。':e.message)}}finally{clearTimeout(timer);busy=false;el('cancel').disabled=true}
});
el('check').onclick=check;
el('cancel').onclick=()=>{controller?.abort();post('linlee-ai-result',{error:'已取消分析。'});done=true;status('已取消分析。');el('cancel').disabled=true;el('check').disabled=true};
window.addEventListener('pagehide',()=>controller?.abort());
