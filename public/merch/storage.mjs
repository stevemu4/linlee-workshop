export async function openDraftStore(scope) {
  const request=indexedDB.open('linlee-merch-plans-v1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('plans',{keyPath:['scope','id']}).createIndex('scope','scope');
  const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('请关闭旧的大货页面后重试'));});
  db.onversionchange=()=>db.close();
  function transaction(mode,work) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('plans',mode),store=tx.objectStore('plans');let result,issue;
      const done=v=>{result=v;}, fail=e=>{issue=e;tx.abort();};
      tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(issue||tx.error||Error('草稿保存失败'));
      work(store,done,fail);
    });
  }
  return {
    list:()=>transaction('readonly',(s,done)=>{const q=s.index('scope').getAll(scope);q.onsuccess=()=>done(q.result.sort((a,b)=>b.updated-a.updated));}),
    save:(plan,rev)=>transaction('readwrite',(s,done,fail)=>{
      const q=s.get([scope,plan.id]);q.onsuccess=()=>{
        if((q.result?.rev||0)!==rev){const error=Error('另一窗口已更新此方案');error.name='RevisionConflict';fail(error);return;}
        const record={scope,id:plan.id,plan,rev:rev+1,updated:Date.now()};s.put(record);done(record);
      };
    })
  };
}
