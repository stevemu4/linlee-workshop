// Private Sites D1 service. Neither this credential nor the storage endpoint is
// sent to browser code. D1 primary reads and unique keys enforce atomic claims.
export function createAccountStore(env=process.env,{fetcher=fetch,timeout=15000}={}){
 if(env.ACCOUNT_STORE_ADAPTER && typeof env.ACCOUNT_STORE_ADAPTER.get === 'function')return env.ACCOUNT_STORE_ADAPTER;
 const origin=env.ACCOUNT_STORE_URL,token=env.ACCOUNT_STORE_TOKEN;
 if(!origin||!token||!/^https:\/\/[-a-z0-9.]+\.chatgpt\.site$/.test(origin))throw new Error('account_store_unconfigured');
 async function call(op,params){
  const response=await fetcher(origin+'/api/store',{method:'POST',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+token},body:JSON.stringify({op,...params}),redirect:'error',signal:AbortSignal.timeout(timeout)});
  if(response.status===409){const error=new Error('record_exists');error.code='PRECONDITION_FAILED';throw error}
  if(!response.ok)throw new Error('account_store_unavailable');
  return response.json();
 }
 return {
  get:async key=>(await call('get',{key})).value,
  setJSON:async(key,value,options={})=>call('set',{key,value,onlyIfNew:options.onlyIfNew===true}),
  delete:async key=>call('delete',{key}),
  list:async({prefix})=>call('list',{prefix}),
  reserve:async(key,max,expiresAt)=>(await call('reserve',{key,max,expiresAt})).reserved,
  adminUsers:params=>call('adminUsers',params),
  adminAccess:params=>call('adminAccess',params),
  adminUsage:params=>call('adminUsage',params),
 };
}
