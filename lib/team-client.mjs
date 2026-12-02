export async function teamRequest(account, query='', input){
 const headers={'X-Workshop-Account':account};
 const options={headers,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(30000)};
 if(input!==undefined){headers['Content-Type']='application/json';options.method='POST';options.body=JSON.stringify(input);}
 const response=await fetch('/api/team'+query,options);
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data){const error=new Error(data?.error||'团队项目暂时无法读取。');error.status=response.status;throw error;}
 return data;
}
