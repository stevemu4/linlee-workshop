import {DatabaseSync} from 'node:sqlite';
import {readFileSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export function snapshotDigest(rows){
 const canonical=rows.map(({key,value,expires_at})=>[key,value,expires_at]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
export function importSnapshot(snapshot,filename){
 if(snapshot.format!=='workshop-account-snapshot-v1'||!Array.isArray(snapshot.rows)||!snapshot.rows.length)throw new Error('invalid_snapshot');
 const rows=snapshot.rows;
 if(snapshotDigest(rows)!==snapshot.sha256)throw new Error('snapshot_checksum_mismatch');
 const records=new Map(),counts={};
 for(const row of rows){
  if(typeof row.key!=='string'||!/^[-a-zA-Z0-9_/]{1,240}$/.test(row.key)||typeof row.value!=='string'||!(row.expires_at===null||Number.isSafeInteger(row.expires_at))||records.has(row.key))throw new Error('invalid_record');
  records.set(row.key,JSON.parse(row.value));
  const type=row.key.split('/')[0];counts[type]=(counts[type]||0)+1;
 }
 if(!counts.users||!counts.credentials)throw new Error('missing_accounts');
 for(const [key,user] of records){
  if(!key.startsWith('users/'))continue;
  if(typeof user.id!=='string'||typeof user.name!=='string'||key!=='users/'+createHash('sha256').update(user.name).digest('hex'))throw new Error('invalid_account');
  let version=1,credential;
  while(records.has('credentials/'+user.id+'/'+String(version).padStart(10,'0'))){
   credential=records.get('credentials/'+user.id+'/'+String(version).padStart(10,'0'));
   if(credential.version!==version||credential.algorithm!=='pbkdf2-sha256'||credential.iterations!==600000||!/^\w{32}$/.test(credential.salt)||!/^\w{64}$/.test(credential.passwordHash)||!/^\w{64}$/.test(credential.recoveryHash))throw new Error('invalid_credentials');
   version++;
  }
  if(version===1)throw new Error('missing_credentials');
 }
 // Exclusive creation: never overwrite an existing production database.
 closeSync(openSync(filename,'wx',0o600));
 let db;
 try{
  db=new DatabaseSync(filename);
  db.exec('BEGIN IMMEDIATE; CREATE TABLE account_records(key TEXT PRIMARY KEY NOT NULL,value TEXT NOT NULL,expires_at INTEGER); CREATE INDEX account_records_expiry ON account_records(expires_at);');
  const insert=db.prepare('INSERT INTO account_records(key,value,expires_at) VALUES (?,?,?)');
  for(const row of rows)insert.run(row.key,row.value,row.expires_at);
  if(snapshotDigest(db.prepare('SELECT key,value,expires_at FROM account_records').all())!==snapshot.sha256)throw new Error('import_checksum_mismatch');
  db.exec('COMMIT');
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw new Error('integrity_check_failed');
  db.close();db=null;
  return {ok:true,rows:rows.length,counts,sha256:snapshot.sha256};
 }catch(e){if(db)db.close();unlinkSync(filename);throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [input,output]=process.argv.slice(2);
 if(!input||!output)throw new Error('usage: import-account-snapshot.mjs snapshot.json new.sqlite');
 console.log(JSON.stringify(importSnapshot(JSON.parse(readFileSync(input,'utf8')),output)));
}
