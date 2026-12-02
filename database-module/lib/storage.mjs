export function openStore(name='linlee-briefing-v1'){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(new Error('无法打开本机存储，请允许浏览器存储。'))})}
async function run(name,mode,action){const db=await openStore(name);try{return await new Promise((resolve,reject)=>{const tx=db.transaction('projects',mode),r=action(tx.objectStore('projects'));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(new Error('保存失败，请立即备份项目并检查浏览器空间。'))})}finally{db.close()}}
export function briefingStore(accountId){
 const name='linlee-briefing-scratch:'+encodeURIComponent(accountId);
 return {
  allProjects:()=>run(name,'readonly',s=>s.getAll()),
  saveProject:p=>run(name,'readwrite',s=>s.put(p)),
  deleteProject:id=>run(name,'readwrite',s=>s.delete(id))
 };
}
