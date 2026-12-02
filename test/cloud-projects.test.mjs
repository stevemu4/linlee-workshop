import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProjectStore} from '../server/cloud-projects.mjs';
import {createWorkshopServer} from '../server/server.mjs';
import {createLocalAccountStore} from '../server/local-account-store.mjs';
import {createCloudClient} from '../lib/cloud-client.mjs';
import {createProjectEditor} from '../lib/cloud-editor.mjs';
import {CHUNK_BYTES} from '../lib/cloud-format.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
const source=id=>({format:'linlee-workshop-project',version:1,id,briefing:{id,name:'青柠',source:'首稿',pages:[]}});
const syntheticDrafts=()=>{
 const rows=new Map();
 return {rows,async put(r){rows.set(r.key,structuredClone(r));},async remove(_,key){rows.delete(key);},async removeIfCurrent(_,key,stamp){if(rows.get(key)?.stamp===stamp)rows.delete(key);}};
};

test('cloud manifest commits are durable, conditional, account scoped and idempotent',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'workshop-cloud-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 const path=join(dir,'projects.sqlite');
 let sql=createProjectStore(path,{quotaBytes:CHUNK_BYTES});t.after(()=>sql.close());
 const bytes=Buffer.from('project'),hash=sha(bytes);
 const manifest={id:'项目 1',name:'测试',tools:['briefing'],base:null,chunks:[hash]};
 assert.throws(()=>sql.save('a',manifest),e=>e.status===422);
 sql.stage('a',hash,bytes);
 const first=sql.save('a',manifest);
 assert.deepEqual(sql.save('a',manifest),first);
 sql.close();sql=createProjectStore(path);
 assert.equal(sql.read('a',manifest.id).revision,first.revision);
 assert.deepEqual(Buffer.from(sql.part('a',hash)),bytes);
 assert.deepEqual(sql.list('b'),[]);
 assert.throws(()=>sql.part('b',hash),e=>e.status===404);
 assert.throws(()=>sql.save('b',manifest),e=>e.status===422);
 assert.throws(()=>sql.save('a',{...manifest,name:'旧版本覆盖'}),e=>e.status===409);
 assert.throws(()=>sql.remove('a',manifest.id,'0'.repeat(64)),e=>e.status===409);
 sql.stage('b',hash,bytes);sql.save('b',manifest);
 sql.save('a',{...manifest,id:'第二份'});
 sql.remove('a',manifest.id,first.revision);
 assert.equal(sql.part('a',hash).length,bytes.length);
 sql.remove('a','第二份',first.revision);
 assert.throws(()=>sql.part('a',hash),e=>e.status===404);
 assert.equal(sql.part('b',hash).length,bytes.length);
});

test('cloud stage enforces hash, quota, chunk boundaries and never changes the visible project on failure',()=>{
 const sql=createProjectStore(':memory:',{quotaBytes:7});
 try{
   const bytes=Buffer.from('test'),hash=sha(bytes);
   assert.throws(()=>sql.stage('u','0'.repeat(64),bytes));
   sql.stage('u',hash,bytes);sql.stage('u',hash,bytes);
   assert.throws(()=>sql.stage('u',sha('other'),Buffer.from('other')),e=>e.status===413);
   assert.throws(()=>sql.save('u',{id:'i',name:'项目',tools:['briefing'],base:null,chunks:[hash,hash]}),e=>e.status===400);
   assert.deepEqual(sql.list('u'),[]);
 }finally{sql.close();}
});

test('real account sessions sync illustrated multi-chunk projects, reject a switched account and resume interrupted uploads',async t=>{
 const url='https://workshop.test',accounts=createLocalAccountStore(':memory:',{allowCreate:true}),projects=createProjectStore(':memory:');
 const server=createWorkshopServer({env:{PUBLIC_SITE_URL:url,ACCOUNT_STORE_ADAPTER:accounts,PROJECT_STORE:projects}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));projects.close();accounts.close();});
 const host='http://127.0.0.1:'+server.address().port;
 const register=async name=>{
   const r=await fetch(host+'/api/auth/register',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify({name,password:'test-only-123'})});
   assert.equal(r.status,201);const {user}=await r.json();
   return {id:user.id,cookie:r.headers.getSetCookie().find(c=>c.startsWith('__Host-linleework-session=')).split(';')[0]};
 };
 const [a,b]=await Promise.all([register('云测试甲'),register('云测试乙')]);
 const pushSizes=[];let interrupt=false;
 const as=({id,cookie})=>createCloudClient(id,async(path,init)=>{
   if(init.method==='POST' && path.includes('?chunk=')){pushSizes.push(init.body.length);if(interrupt&&pushSizes.length===2){interrupt=false;return Response.json({error:'测试中断'},{status:503});}}
   return fetch(host+path,{...init,headers:{...init.headers,Origin:url,Cookie:cookie}});
 });
 const api=as(a),other=as(b);
 const project=source('中文-1');project.briefing.image='data:image/png;base64,'+'a'.repeat(550000)+'b'.repeat(650000);
 const write={remoteId:project.id,revision:null,project};
 interrupt=true;await assert.rejects(()=>api.save(write));assert.deepEqual(await api.list(),[]);
 const first=await api.save(write);
 assert(pushSizes.every(n=>n<=CHUNK_BYTES));
 assert.deepEqual((await api.load(project.id)).project,project);
 assert.deepEqual(await other.list(),[]);
 await assert.rejects(()=>other.load(project.id),e=>e.status===404);
 await assert.rejects(()=>as({id:a.id,cookie:b.cookie}).list(),e=>e.status===403);
 assert.equal((await fetch(host+'/api/projects')).status,401);
 assert.equal((await fetch(host+'/api/projects',{method:'POST',headers:{Origin:'https://unrelated.test',Cookie:a.cookie,'X-Workshop-Account':a.id,'Content-Type':'application/json'},body:'{}'})).status,403);
 const next=structuredClone(project);next.briefing.source='甲';
 const changed=await api.save({...write,revision:first.revision,project:next});
 const stale=structuredClone(project);stale.briefing.source='乙';
 await assert.rejects(()=>api.save({...write,revision:first.revision,project:stale}),e=>e.status===409);
 await api.remove(changed);assert.deepEqual(await api.list(),[]);
});

test('conflicting cloud edits fork just once, offline edits survive restart, and a late response cannot clear newer local work',async()=>{
 const drafts=syntheticDrafts(),cloud=new Map();
 let online=true,block=null;
 const client={async save(input){
    if(!online)throw new TypeError('offline');
    const old=cloud.get(input.remoteId);
    if((old?.revision??null)!==input.revision)throw Object.assign(new Error('conflict'),{status:409});
    const revision=crypto.randomUUID();
    cloud.set(input.remoteId,{...structuredClone(input),revision});
    if(block){const wait=block;block=null;await wait;}
    return {revision};
 }};
 const options={owner:'A',client,drafts,onState(){},delay:60000};
 const p=source('spring');
 const a=createProjectEditor({project:p,remoteId:p.id,revision:null,pending:true},options);
 await a.start();await a.sync();
 const b=createProjectEditor(structuredClone(cloud.get(p.id)),options);
 await a.briefing.saveProject({...p.briefing,source:'甲稿'});await a.sync();
 await b.briefing.saveProject({...p.briefing,source:'乙稿'});await b.sync();
 assert.equal(cloud.size,2);assert.equal(cloud.get(p.id).project.briefing.source,'甲稿');
 assert.match(b.state().name,/冲突副本/);assert.equal(cloud.get(b.state().remoteId).project.briefing.source,'乙稿');
 let done;block=new Promise(resolve=>{done=resolve;});
 await b.briefing.saveProject({...p.briefing,source:'较早'});const flight=b.sync();
 await b.briefing.saveProject({...p.briefing,source:'更晚'});done();await flight;
 assert(b.state().dirty);assert.equal(drafts.rows.get(b.key).project.briefing.source,'更晚');
 online=false;await b.sync();assert(b.state().dirty);assert.equal(b.state().status,'error');
 const restored=createProjectEditor(drafts.rows.get(b.key),options);await restored.start();b.stop();a.stop();
 assert(!drafts.rows.has(b.key));assert.equal((await restored.briefing.allProjects())[0].source,'更晚');
 online=true;await restored.sync();assert(!restored.state().dirty);assert.equal(cloud.size,2);
 assert.equal(cloud.get(restored.state().remoteId).project.briefing.source,'更晚');
 await restored.briefing.saveProject({...p.briefing,source:'切换前的最后一笔'});
 await restored.settle();restored.stop();
 assert.equal(cloud.get(restored.state().remoteId).project.briefing.source,'切换前的最后一笔');
});
