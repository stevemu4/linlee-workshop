export function openStore(){return new Promise((resolve,reject)=>{const r=indexedDB.open('linlee-briefing-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(new Error('无法打开本机存储，请允许浏览器存储。'))})}
async function run(mode,action){const db=await openStore();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('projects',mode),r=action(tx.objectStore('projects'));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(new Error('保存失败，请立即备份项目并检查浏览器空间。'))})}finally{db.close()}}
export const allProjects=()=>run('readonly',s=>s.getAll());
export const saveProject=p=>run('readwrite',s=>s.put(p));
export const deleteProject=id=>run('readwrite',s=>s.delete(id));
