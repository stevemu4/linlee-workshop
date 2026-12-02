/* Company key stays on the existing workshop server. No credential in messages. */
const COMPANY_AI_ORIGIN = WORKSHOP_EMBEDDED ? window.location.origin : 'https://linleework.auspex-ai.cn';
function companyAnalyze(payload,{signal}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException('Cancelled','AbortError'));return}
  const id=crypto.randomUUID(),popup=window.open(COMPANY_AI_ORIGIN+'/calculator-ai.html#'+id,'linlee-ai-'+id,'popup,width=620,height=650');
  if(!popup){reject(Error('请允许分析窗口弹出，再点一次 AI 分析。'));return}
  let sent=false,finished=false;const started=Date.now();
  const finish=(err,result)=>{if(finished)return;finished=true;clearInterval(timer);window.removeEventListener('message',receive);signal?.removeEventListener('abort',cancel);err?reject(err):resolve(result)};
  const cancel=()=>{popup.postMessage({type:'linlee-ai-cancel',id},COMPANY_AI_ORIGIN);finish(new DOMException('Cancelled','AbortError'))};
  const receive=e=>{
   if(e.origin!==COMPANY_AI_ORIGIN||e.source!==popup||e.data?.id!==id)return;
   if(e.data.type==='linlee-ai-ready'&&!sent){sent=true;popup.postMessage({type:'linlee-ai-request',id,payload},COMPANY_AI_ORIGIN)}
   else if(e.data.type==='linlee-ai-result'&&sent){if(e.data.error)finish(Error(String(e.data.error).slice(0,300)));else if(!e.data.result||typeof e.data.result!=='object')finish(Error('AI返回格式不正确。'));else finish(null,e.data.result)}
  };
  window.addEventListener('message',receive);signal?.addEventListener('abort',cancel,{once:true});
  const timer=setInterval(()=>{if(popup.closed)finish(Error('分析窗口已关闭，原内容未改动。'));else if(Date.now()-started>600000)cancel();else if(!sent)popup.postMessage({type:'linlee-ai-hello',id},COMPANY_AI_ORIGIN)},500);
 });
}
