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
