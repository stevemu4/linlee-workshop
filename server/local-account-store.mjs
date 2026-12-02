import {DatabaseSync} from 'node:sqlite';
import {chmodSync,existsSync} from 'node:fs';
import {handleLocalStore} from './account-operations.mjs';

// Not an HTTP listener: only the server process can call this adapter.
export function createLocalAccountStore(filename,{allowCreate=false}={}){
 if(!allowCreate && (filename===':memory:' || !existsSync(filename)))throw new Error('account_store_not_migrated');
 const db=new DatabaseSync(filename,{open:true,readOnly:false});
 if(filename!==':memory:')chmodSync(filename,0o600);
 db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
 if(allowCreate)db.exec('CREATE TABLE IF NOT EXISTS account_records(key TEXT PRIMARY KEY NOT NULL,value TEXT NOT NULL,expires_at INTEGER); CREATE INDEX IF NOT EXISTS account_records_expiry ON account_records(expires_at);');
 // Missing/corrupt migration fails startup instead of silently creating an empty account store.
 try{db.prepare('SELECT key,value,expires_at FROM account_records LIMIT 1').all()}catch(e){db.close();throw e}
 const bridge={
  withSession(){return this},
  prepare(sql){
   const statement=db.prepare(sql);let params=[];
   return {bind(...values){params=values;return this},
    first(){return statement.get(...params)??null},
    all(){return {results:statement.all(...params)}},
    run(){return {meta:{changes:Number(statement.run(...params).changes)}}}};
  },
  batch(statements){
   db.exec('BEGIN IMMEDIATE');
   try{const rows=statements.map(s=>s.all());db.exec('COMMIT');return rows}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 };
 async function call(op,params){
  const response=await handleLocalStore({DB:bridge},new Request('https://local-account-store.invalid/api/store',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,...params})}));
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
  close:()=>db.close(),
 };
}
