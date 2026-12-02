import {TEMPLATES as templates,NODE_STATUS as statuses} from '../app/campaign/core/templates.js';
import {DatabaseSync} from 'node:sqlite';
import {createProject,setNodeStatus,advanceCollab,updateProject,updateNode,saveBudgetLine,ActionError} from '../app/campaign/core/actions.js';
import {chmodSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {adminIds,requireWorkshop} from '../lib/account-auth.mjs';
import {CHUNK_BYTES,MAX_CHUNKS,toolNames,validId} from '../lib/cloud-format.mjs';

const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const validHashes = value => Array.isArray(value) && value.length > 0 && value.length <= MAX_CHUNKS && value.every(validHash);
class ProjectError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
const fail = (status,message) => { throw new ProjectError(status,message); };
const conflict = () => fail(409,'云端已有其他修改。');

export function createProjectStore(filename,{quotaBytes=512*1024*1024,now=Date.now}={}) {
  const db = new DatabaseSync(filename);
  if(filename !== ':memory:') chmodSync(filename,0o600);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS projects (
      owner TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, tools TEXT NOT NULL,
      revision TEXT NOT NULL, updated INTEGER NOT NULL, chunks TEXT NOT NULL,
      PRIMARY KEY (owner,id)
    );
    CREATE TABLE IF NOT EXISTS chunks (
      owner TEXT NOT NULL, hash TEXT NOT NULL, bytes BLOB NOT NULL, touched INTEGER NOT NULL,
      PRIMARY KEY (owner,hash)
    );
    CREATE TABLE IF NOT EXISTS team_summary(owner TEXT,id TEXT,summary TEXT NOT NULL,PRIMARY KEY(owner,id),FOREIGN KEY(owner,id) REFERENCES projects(owner,id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS chunk_age ON chunks(touched);
    CREATE TABLE IF NOT EXISTS project_refs (
      owner TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (owner,id,hash),
      FOREIGN KEY(owner,id) REFERENCES projects(owner,id) ON DELETE CASCADE,
      FOREIGN KEY(owner,hash) REFERENCES chunks(owner,hash)
    );
    CREATE INDEX IF NOT EXISTS chunk_refs ON project_refs(owner,hash);`);
  const get = db.prepare('SELECT id,name,tools,updated,revision,chunks FROM projects WHERE owner=? AND id=?');
  const chunk = db.prepare('SELECT length(bytes) AS size FROM chunks WHERE owner=? AND hash=?');
  const dropOrphan=db.prepare('DELETE FROM chunks WHERE owner=? AND hash=? AND NOT EXISTS (SELECT 1 FROM project_refs r WHERE r.owner=chunks.owner AND r.hash=chunks.hash)');
  function release(owner,row) {
    if(row) for(const hash of new Set(JSON.parse(row.chunks)))dropOrphan.run(owner,hash);
  }
  const publicRow = ({id,name,tools,updated,revision}) => ({id,name,tools:JSON.parse(tools),updated,revision});
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result=fn(); db.exec('COMMIT'); return result; }
    catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  let nextCleanup = 0;
  function cleanup() {
    if(now() < nextCleanup) return;
    db.prepare('DELETE FROM chunks WHERE touched < ? AND NOT EXISTS (SELECT 1 FROM project_refs r WHERE r.owner=chunks.owner AND r.hash=chunks.hash)').run(now()-86400000);
    nextCleanup=now()+60000;
  }
  return {
    publish(owner,input,team,account){
      if(!team?.member(account))fail(403,'需要已绑定的营销部账号才能共享。');
      if(!/^device-[a-f0-9-]{36}$/.test(input.id)||input.base!==null||!Array.isArray(input.history)||!input.history.length)fail(400,'本机项目格式无效。');
      db.prepare('ATTACH DATABASE ? AS team_board').run(team.file);
      try{
        return this.save(owner,input,connection=>publishBoard(connection,input,account));
      }finally{db.exec('DETACH DATABASE team_board');}
    },
    close:()=>db.close(),
    list(owner) {
      if(owner==='team:marketing')return db.prepare('SELECT p.id,p.name,p.tools,p.updated,p.revision,s.summary FROM projects p LEFT JOIN team_summary s ON p.owner=s.owner AND p.id=s.id WHERE p.owner=? ORDER BY p.updated DESC,p.id').all(owner).map(row=>({...publicRow(row),summary:JSON.parse(row.summary||'null')}));
      return db.prepare('SELECT id,name,tools,updated,revision FROM projects WHERE owner=? ORDER BY updated DESC,id').all(owner).map(publicRow);
    },
    read(owner,id) {
      const row=get.get(owner,id);
      if(!row) fail(404,'找不到这个云端项目。');
      return {...publicRow(row),chunks:JSON.parse(row.chunks)};
    },
    part(owner,hash) {
      const row=db.prepare('SELECT bytes FROM chunks WHERE owner=? AND hash=?').get(owner,hash);
      if(!row) fail(404,'项目分片已过期，请重试。');
      return row.bytes;
    },
    missing(owner,hashes) {
      if(!validHashes(hashes)) fail(400,'项目分片清单无效。');
      return [...new Set(hashes)].filter(hash=>!chunk.get(owner,hash));
    },
    stage(owner,hash,bytes) {
      if(!validHash(hash) || !bytes.length || bytes.length>CHUNK_BYTES || createHash('sha256').update(bytes).digest('hex')!==hash) fail(400,'项目分片校验失败。');
      transaction(()=>{
        cleanup();
        if(!chunk.get(owner,hash)){
          const {used}=db.prepare('SELECT COALESCE(SUM(length(bytes)),0) AS used FROM chunks WHERE owner=?').get(owner);
          if(used+bytes.length>quotaBytes) fail(413,'账号云空间已满，请整理云端项目后重试。');
        }
        db.prepare('INSERT INTO chunks VALUES(?,?,?,?) ON CONFLICT(owner,hash) DO UPDATE SET touched=excluded.touched').run(owner,hash,bytes,now());
      });
    },
    save(owner,{id,name,tools,chunks,base,summary},publish) {
      if(!validId(id) || typeof name!=='string' || !name.trim() || name.length>220 ||
          !Array.isArray(tools) || !tools.length || tools.length>3 || !tools.every(key=>Object.hasOwn(toolNames,key)) ||
          !validHashes(chunks) || !(base===null || validHash(base))) fail(400,'项目清单无效。');
      return transaction(()=>{
        const old=get.get(owner,id), title=name.trim();
        if(publish)publish(db);
        const names=JSON.stringify(tools), manifest=JSON.stringify(chunks);
        // Retrying after a lost success response is safe even if the previous revision is stale.
        if(old && old.chunks===manifest && old.name===title && old.tools===names) return publicRow(old);
        if((old?.revision??null)!==base) conflict();
        if(!old && db.prepare('SELECT COUNT(*) AS n FROM projects WHERE owner=?').get(owner).n>=500) fail(413,'账号云端项目已达 500 个。');
        for(const [index,hash] of chunks.entries()){
          const part=chunk.get(owner,hash);
          if(!part) fail(422,'项目分片尚未传完，请重试。');
          if(index<chunks.length-1 && part.size!==CHUNK_BYTES) fail(400,'项目分片长度无效。');
        }
        const updated=now();
        const revision=createHash('sha256').update(JSON.stringify([base,title,tools,chunks])).digest('hex');
        db.prepare('INSERT INTO projects VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET name=excluded.name,tools=excluded.tools,revision=excluded.revision,updated=excluded.updated,chunks=excluded.chunks').run(owner,id,title,names,revision,updated,manifest);
        db.prepare('DELETE FROM project_refs WHERE owner=? AND id=?').run(owner,id);
        const ref=db.prepare('INSERT INTO project_refs VALUES(?,?,?)');
        for(const hash of new Set(chunks)) ref.run(owner,id,hash);
        if(owner==='team:marketing'&&summary){
          const text=JSON.stringify(summary);
          if(text.length>4096)fail(400,'工具摘要过长。');
          db.prepare('INSERT OR REPLACE INTO team_summary VALUES(?,?,?)').run(owner,id,text);
        }
        release(owner,old);
        return {id,name:title,tools,revision,updated};
      });
    },
    remove(owner,id,base) {
      if(!validId(id) || !validHash(base)) fail(400,'项目版本无效。');
      transaction(()=>{
        const old=get.get(owner,id);
        if(!db.prepare('DELETE FROM projects WHERE owner=? AND id=? AND revision=?').run(owner,id,base).changes) conflict();
        release(owner,old);
      });
    }
  };
}

// The board and tool manifest become visible together. Uploaded chunks can be retried independently.
function publishBoard(db,input,account){
  const person=db.prepare('SELECT person FROM team_board.membership WHERE account=?').get(account)?.person;
  if(!person)fail(403,'营销部权限已变更。');
  const board=JSON.parse(db.prepare('SELECT data FROM team_board.board WHERE id=1').get().data);
  const digest=createHash('sha256').update(JSON.stringify([account,input.id,input.history,input.chunks])).digest('hex');
  if(db.prepare('SELECT 1 FROM team_board.imports WHERE digest=?').get(digest))return;
  if(board.projects.some(p=>p.id===input.id)||db.prepare('SELECT 1 FROM projects WHERE owner=? AND id=?').get('team:marketing',input.id))fail(409,'团队已有同一项目。请打开共享版本继续编辑。');
  for(const [i,entry] of input.history.entries()){
    const {op,payload,now}=entry||{};
    if(!payload||Object.values(payload).some(v=>!['string','boolean','number'].includes(typeof v))||typeof now!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(now))fail(400,'项目记录格式无效。');
    const ctx={operatorId:person,source:'local',today:now.slice(0,10),now};
    if(i===0 && op==='createProject' && payload.id===input.id){
      if(Object.values(payload).some(v=>typeof v!=='string')||!Object.hasOwn(templates,payload.template)||typeof payload.name!=='string'
        ||board.nodes.some(n=>n.id.startsWith(input.id+'-N')))fail(400,'项目信息无效。');
      createProject(board,payload.ownerId==='device-owner'?{...payload,ownerId:person}:payload,ctx);
    }else if(i>0 && op==='setNodeStatus' && board.nodes.some(n=>n.id===payload.nodeId && n.projectId===input.id)){
      if(['status','note','blockedReason'].some(k=>k in payload && typeof payload[k]!=='string') || (payload.status && !Object.hasOwn(statuses,payload.status)))fail(400,'节点状态无效。');
      setNodeStatus(board,payload,ctx);
    }else if(i>0 && op==='advanceCollab' && board.collabs.some(c=>c.id===payload.collabId && c.projectId===input.id)){
      advanceCollab(board,payload,ctx);
    }else if(i>0 && (op==='updateProject'||op==='saveBudgetLine') && payload.projectId===input.id){
      (op==='updateProject'?updateProject:saveBudgetLine)(board,payload,ctx);
    }else if(i>0 && op==='updateNode' && board.nodes.some(n=>n.id===payload.nodeId && n.projectId===input.id)){
      updateNode(board,payload,ctx);
    }else fail(400,'项目记录与所选项目不匹配。');
  }
  db.prepare('UPDATE team_board.board SET data=?,rev=rev+1 WHERE id=1').run(JSON.stringify(board));
  db.prepare('INSERT INTO team_board.imports VALUES(?)').run(digest);
}

export const projectEndpoint = requireWorkshop(async ({request,env,account})=>{
  const url=new URL(request.url), team=url.searchParams.get('space')==='marketing';
  const owner=team?'team:marketing':account.id;
  const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
  try {
    // Detect a stale tab whose browser cookie has since switched to another account.
    if(request.headers.get('X-Workshop-Account')!==account.id) fail(403,'登录账号已切换，请刷新工作坊。');
    const admin=team&&adminIds(env).has(account.id);
    if(team && !admin && !env.CAMPAIGN_STORE?.member(account.id)) fail(403,'尚未开通营销部共享项目。');
    const store=env.PROJECT_STORE;
    if(!store) fail(503,'项目云存储暂时不可用。');
    const hash=url.searchParams.get('chunk');
    if(hash!==null&&!validHash(hash)) fail(400,'项目分片标识无效。');
    if(request.method==='GET'){
      if(hash) return new Response(store.part(owner,hash),{headers:{'Content-Type':'application/octet-stream','Cache-Control':'private, no-store'}});
      return json(url.searchParams.has('id')?store.read(owner,url.searchParams.get('id')):{projects:store.list(owner)});
    }
    if(request.method!=='POST') fail(405,'请求方式不支持。');
    if(request.headers.get('origin')!==new URL(env.PUBLIC_SITE_URL||'https://linleework.auspex-ai.cn').origin) fail(403,'请从工作坊页面操作。');
    const type=request.headers.get('content-type')?.split(';')[0];
    if(hash){
      if(type!=='application/octet-stream') fail(415,'项目分片格式无效。');
      store.stage(owner,hash,request._rawBodyBuffer??Buffer.from(await request.arrayBuffer()));
      return json({ok:true});
    }
    if(type!=='application/json') fail(415,'项目清单格式无效。');
    let input; try{input=await request.json()}catch{fail(400,'项目清单无法读取。')}
    switch(input?.op){
      case 'missing': return json({missing:store.missing(owner,input.chunks)});
      case 'publish-device': if(!team)fail(400,'请选择团队共享空间。');return json(store.publish(owner,input,env.CAMPAIGN_STORE,account.id));
      case 'save': return json(store.save(owner,input));
      case 'delete': if(team && !admin) fail(403,'只有管理员可以删除团队工具稿。'); store.remove(owner,input.id,input.base); return json({ok:true});
      default: fail(400,'未知的项目操作。');
    }
  } catch(error) {
    return error instanceof ProjectError||error instanceof ActionError?json({error:error.message},error.status):json({error:'项目同步暂时不可用，请稍后重试。'},503);
  }
});
