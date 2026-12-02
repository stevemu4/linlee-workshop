import {DatabaseSync} from 'node:sqlite';
import {chmodSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {accountStore, adminIds, requireWorkshop} from '../lib/account-auth.mjs';
import {people} from '../app/campaign/core/people.js';
import {attachProjectEditGrant, createProject, setNodeStatus, advanceCollab, updateProject, updateNode, saveBudgetLine, ActionError} from '../app/campaign/core/actions.js';

const actions={createProject,setNodeStatus,advanceCollab,updateProject,updateNode,saveBudgetLine};
const related=['nodes','assets','budgetLines','logs','collabs','dailySummaries'];
const day=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
const invalid=(message,status=400)=>{throw new ActionError(message,status)};
const sha=text=>createHash('sha256').update(text).digest('hex');
const presetRoles=[...new Set(people.map(p=>p.role))];
function roleTitle(value){
 const title=typeof value==='string'?value.trim():'';
 if(!title||Array.from(title).length>32||/[\p{C}<>]/u.test(title))invalid('岗位名称需为 1 至 32 个可显示字符。');
 return title;
}
const empty=()=>({meta:{today:day(),source:'cloud'},people:structuredClone(people),projects:[],...Object.fromEntries(related.map(k=>[k,[]]))});
const cleanId=id=>typeof id==='string' && id.length>0 && id.length<=512 && !/[\u0000-\u001f]/.test(id);
export function createTeamStore(file){
 const db=new DatabaseSync(file);
 if(file!==':memory:')chmodSync(file,0o600);
 db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS membership(account TEXT PRIMARY KEY, person TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS project_edit_grants(account TEXT PRIMARY KEY,person TEXT NOT NULL,expires_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS position_titles(person TEXT PRIMARY KEY,title TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS binding_requests(account TEXT PRIMARY KEY, name TEXT NOT NULL, person TEXT NOT NULL, ticket TEXT UNIQUE NOT NULL, status TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS board(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL,rev INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS receipts(account TEXT, request TEXT, result TEXT, PRIMARY KEY(account,request));
 CREATE TABLE IF NOT EXISTS imports(digest TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS access_log(at TEXT,actor TEXT,account TEXT,person TEXT);`);
 db.prepare('INSERT OR IGNORE INTO board VALUES(1,?,0)').run(JSON.stringify(empty()));
 const member=id=>db.prepare('SELECT person FROM membership WHERE account=?').get(id)?.person||null;
 const editUntil=(account,person)=>db.prepare('SELECT expires_at FROM project_edit_grants WHERE account=? AND person=? AND expires_at>?').get(account,person,Date.now())?.expires_at ?? 0;
 const rows=()=>db.prepare('SELECT account,person FROM membership').all();
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}
 function snapshot(){
  const {data,rev}=db.prepare('SELECT data,rev FROM board WHERE id=1').get();
  const value=JSON.parse(data);value.meta.today=day();return {data:value,rev};
 }
 function apply(account,input,isAdmin){
  return transaction(()=>{
   const me=member(account);
   if(!me&&!isAdmin)invalid('请联系工作坊管理员开通营销部项目权限。',403);
   const {data,rev}=snapshot();
   if(input.op==='import'){
    if(!isAdmin)invalid('仅管理员可迁入团队项目。',403);
    const p=input.project, children=input.related;
    if(!p||!cleanId(p.id)||typeof p.name!=='string'||!p.name.trim()||typeof p.code!=='string'||!p.team||!p.links||!children||related.some(k=>!Array.isArray(children[k])||children[k].some(row=>!row||row.projectId!==p.id)))invalid('原项目格式无效，已保留浏览器原稿。');
    const fingerprint=sha(JSON.stringify([p,...related.map(k=>children[k])]));
    if(db.prepare('SELECT 1 FROM imports WHERE digest=?').get(fingerprint))return {ok:true};
    if(data.projects.some(row=>row.id===p.id))invalid('云端已有同 ID 项目，已保留本机版本，请管理员核对。',409);
    for(const k of ['nodes','assets','budgetLines','collabs']){
     const ids=new Set(data[k].map(row=>row.id));
     for(const row of children[k]){if(!cleanId(row.id)||ids.has(row.id))invalid('项目关联记录 ID 重复。',409);ids.add(row.id)}
    }
    data.projects.push(p);for(const k of related)data[k].push(...children[k]);
    db.prepare('INSERT INTO imports VALUES(?)').run(fingerprint);
   }else{
    if(!me)invalid('请管理员先为操作账号绑定成员。',403);
    if(!Object.hasOwn(actions,input.op)||!cleanId(input.requestId)||!input.payload||typeof input.payload!=='object')invalid('项目操作无效。');
    const projectEditUntil=editUntil(account,me);
    const previous=db.prepare('SELECT result FROM receipts WHERE account=? AND request=?').get(account,input.requestId);
    if(previous)return {result:JSON.parse(previous.result),...snapshot(),projectEditUntil};
    if(input.rev!==rev)invalid('项目已被更新，请查看最新版后重新操作。',409);
    attachProjectEditGrant(data,me,projectEditUntil);
    const result=actions[input.op](data,input.payload,{operatorId:me,source:'web',today:day(),now:new Date().toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'})});
    db.prepare('INSERT INTO receipts VALUES(?,?,?)').run(account,input.requestId,JSON.stringify(result));
    db.prepare('UPDATE board SET data=?,rev=rev+1 WHERE id=1').run(JSON.stringify(data));
    return {data,rev:rev+1,result,projectEditUntil};
   }
   db.prepare('UPDATE board SET data=?,rev=rev+1 WHERE id=1').run(JSON.stringify(data));return {ok:true};
  });
 }
 const pending=()=>db.prepare("SELECT account,name,person,ticket FROM binding_requests WHERE status='pending' ORDER BY rowid").all();
 const requestFor=account=>db.prepare('SELECT person,ticket,status FROM binding_requests WHERE account=?').get(account)||null;
 function titleOf(person){
  if(!person)return '';
  return db.prepare('SELECT title FROM position_titles WHERE person=?').get(person)?.title||people.find(p=>p.id===person)?.role||'';
 }
 function labelRequest(person){return person.startsWith('role:')?person.slice(5):titleOf(person)}
 function rename(account,expected,value){
  return transaction(()=>{
   if(!expected||member(account)!==expected)invalid('岗位绑定已变化，请刷新。',409);
   const title=roleTitle(value);
   db.prepare('INSERT OR REPLACE INTO position_titles VALUES(?,?)').run(expected,title);
   if(expected.startsWith('job-')){
    const {data}=snapshot();const person=data.people.find(p=>p.id===expected);
    person.name=title;
    db.prepare('UPDATE board SET data=?,rev=rev+1 WHERE id=1').run(JSON.stringify(data));
   }
   return title;
  });
 }
 function requestBinding(account,name,value){
  const person='role:'+roleTitle(value);
  return transaction(()=>{
   if(member(account))invalid('账号已有岗位绑定。',409);
   const old=requestFor(account);
   if(old?.status==='pending'){
    if(old.person===person)return old;
    invalid('请先撤回当前申请。',409);
   }
   const ticket=randomUUID();
   db.prepare("INSERT OR REPLACE INTO binding_requests VALUES(?,?,?,?,'pending')").run(account,name,person,ticket);
   return requestFor(account);
  });
 }
 function assign(actor,account,person,expected){
   const old=member(account);
   if(old!==expected)invalid('成员绑定已有变化，请刷新。',409);
   if(person!==null&&!snapshot().data.people.some(p=>p.id===person))invalid('请选择现有营销部成员。');
   if(person && rows().some(row=>row.person===person && row.account!==account))invalid('该成员已绑定其他账号。',409);
   if(old!==person)db.prepare('DELETE FROM project_edit_grants WHERE account=?').run(account);
   db.prepare('DELETE FROM membership WHERE account=?').run(account);
   if(person)db.prepare('INSERT INTO membership VALUES(?,?)').run(account,person);
   db.prepare('INSERT INTO access_log VALUES(?,?,?,?)').run(new Date().toISOString(),actor,account,person);
   db.prepare('DELETE FROM binding_requests WHERE account=?').run(account);
   if(person)db.prepare("UPDATE binding_requests SET status='unavailable' WHERE person=? AND status='pending'").run(person);
 }
 function review(actor,account,ticket,approve,seat){
  transaction(()=>{
   const request=requestFor(account);
   if(!request || request.status!=='pending' || request.ticket!==ticket)invalid('申请已变化，请刷新后重试。',409);
   if(approve){
    const title=labelRequest(request.person);
    let person=request.person;
    if(person.startsWith('role:')){
     const {data}=snapshot();
     if(seat){
      if(!data.people.some(p=>p.id===seat&&p.role===title))invalid('请选择与申请岗位一致的已有分工。',409);
      person=seat;
     }else{
      person='job-'+randomUUID();
      data.people.push({id:person,name:title,role:presetRoles.includes(title)?title:'其他',dept:'品牌营销部'});
      db.prepare('UPDATE board SET data=?,rev=rev+1 WHERE id=1').run(JSON.stringify(data));
      db.prepare('INSERT INTO position_titles VALUES(?,?)').run(person,title);
     }
    }
    assign(actor,account,person,null);
   }
   else db.prepare("UPDATE binding_requests SET status='declined' WHERE account=?").run(account);
  });
 }
 return {file,member,rows,snapshot,editUntil,apply,pending,requestFor,titleOf,labelRequest,rename,requestBinding,review,close:()=>db.close(),
  bind:(actor,account,person,expected)=>transaction(()=>assign(actor,account,person,expected)),
  withdraw(account,ticket){
   const res=db.prepare("DELETE FROM binding_requests WHERE account=? AND ticket=? AND status='pending'").run(account,ticket);
   if(!res.changes)invalid('申请已变化，请刷新后重试。',409);
  }
 };
}
export const teamEndpoint=requireWorkshop(async({request,env,account})=>{
 const store=env.CAMPAIGN_STORE, isAdmin=adminIds(env).has(account.id);
 try{
  if(!store)invalid('团队项目库暂时不可用。',503);
  if(request.headers.get('X-Workshop-Account')!==account.id)invalid('账号已切换，请刷新页面。',403);
  const access={me:store.member(account.id),isAdmin};
  if(request.method==='GET'){
   const view=new URL(request.url).searchParams.get('view');
   if(view==='access')return Response.json({...access,positionTitle:store.titleOf(access.me)});
   if(view==='binding'){
    const r=store.requestFor(account.id);
    return Response.json({me:access.me,title:store.titleOf(access.me),choices:presetRoles,request:r?{ticket:r.ticket,status:r.status,title:store.labelRequest(r.person)}:null});
   }
   if(view==='members'){
    if(!isAdmin)invalid('需要管理员权限。',403);
    const roster=store.snapshot().data.people.map(p=>({id:p.id,role:p.role,title:store.titleOf(p.id)||p.role}));
    return Response.json({members:store.rows(),people:roster,requests:store.pending().map(r=>({...r,title:store.labelRequest(r.person)}))});
   }
   if(!access.me&&!isAdmin)invalid('尚未开通营销部共享项目，请联系工作坊管理员。',403);
   return Response.json({...access,...store.snapshot(),projectEditUntil:store.editUntil(account.id,access.me)});
  }
  if(request.method!=='POST'||request.headers.get('origin')!==new URL(env.PUBLIC_SITE_URL).origin||!request.headers.get('content-type')?.startsWith('application/json'))invalid('请从工作坊操作。',403);
  let input;try{input=await request.json()}catch{invalid('提交内容格式无效。')}
  if(!input||typeof input!=='object')invalid('提交内容格式无效。');
  if(input.op==='renamePosition')return Response.json({title:store.rename(account.id,input.expected,input.title)});
  if(input.op==='requestBinding'){
   return Response.json(store.requestBinding(account.id,account.name,input.title));
  }
  if(input.op==='withdrawBinding'){
   if(!cleanId(input.ticket))invalid('申请无效。');
   store.withdraw(account.id,input.ticket);return Response.json({ok:true});
  }
  if(input.op==='reviewBinding'){
   if(!isAdmin)invalid('需要管理员权限。',403);
   if(!cleanId(input.account)||!cleanId(input.ticket)||!['approve','decline'].includes(input.decision))invalid('申请无效。');
   const req=store.pending().find(r=>r.account===input.account&&r.ticket===input.ticket);
   if(!req)invalid('申请已变化，请刷新。',409);
   if(input.decision==='approve'){
    const target=await accountStore(env).get('users/'+sha(req.name));
    if(target?.id!==req.account||target.disabled)invalid('账号已变化或已停用。',409);
   }
   store.review(account.id,input.account,input.ticket,input.decision==='approve',input.seat);
   return Response.json({ok:true});
  }
  if(input.op==='bind'){
   if(!isAdmin)invalid('需要管理员权限。',403);
   if(typeof input.name!=='string'||!cleanId(input.account))invalid('账号无效。');
   const target=await accountStore(env).get('users/'+sha(input.name.trim().toLowerCase()));
   if(target?.id!==input.account||target.disabled&&input.person!==null)invalid('账号已变化或已停用。',409);
   store.bind(account.id,input.account,input.person,input.expected);
   return Response.json({ok:true});
  }
  return Response.json(store.apply(account.id,input,isAdmin));
 }catch(e){return Response.json({error:e instanceof ActionError?e.message:'团队项目服务暂时不可用。'},{status:e instanceof ActionError?e.status:503})}
});
