import {request as httpsRequest} from 'node:https';

// EdgeOne's global fetch rewrites some model-provider requests to an unresolved
// {{pages_proxy_host}}. Native HTTPS preserves the configured host, SNI and TLS
// verification. No IP pinning, alternative provider or TLS bypass is used.
export function httpsFetch(input,options={}) {
 return new Promise((resolve,reject)=>{
  const url=new URL(input);if(url.protocol!=='https:'){reject(new TypeError('HTTPS required'));return}
  const {method='GET',headers={},body,signal,maxResponseBytes=4*1024*1024}=options;
  const requestHeaders=Object.fromEntries(new Headers(headers).entries());
  if(body!==undefined&&!requestHeaders['content-length'])requestHeaders['content-length']=String(Buffer.byteLength(body));
  let settled=false;
  const fail=e=>{if(!settled){settled=true;reject(e)}};
  const req=httpsRequest(url,{method,headers:requestHeaders,signal},res=>{
   const chunks=[];let size=0;
   res.on('data',chunk=>{size+=chunk.length;if(size>maxResponseBytes){const error=new Error('Upstream response too large');error.code='RESPONSE_TOO_LARGE';res.destroy(error);req.destroy(error);return}chunks.push(chunk)});
   res.on('error',fail);
   res.on('aborted',()=>{const error=new Error('Upstream response interrupted');error.code='ECONNRESET';fail(error)});
   res.on('end',()=>{if(settled)return;settled=true;const h=new Headers();for(const [k,v] of Object.entries(res.headers)){if(v!==undefined)h.set(k,Array.isArray(v)?v.join(', '):v)}resolve(new Response([204,205,304].includes(res.statusCode)?null:Buffer.concat(chunks),{status:res.statusCode||502,headers:h}))});
  });
  req.on('error',fail);
  if(body!==undefined)req.write(body);
  req.end();
 });
}

export async function modelFetch(url,options,{transport=httpsFetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}) {
 for(let attempt=0;attempt<3;attempt++){
  options.signal?.throwIfAborted();
  const response=await transport(url,options);
  if(![502,503,504].includes(response.status)||attempt===2)return response;
  await response.body?.cancel();
  await wait(1000*(attempt+1));
 }
}
