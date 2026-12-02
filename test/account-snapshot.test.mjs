import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomUUID,pbkdf2Sync} from 'node:crypto';
import {snapshotDigest,importSnapshot} from '../server/import-account-snapshot.mjs';
import {createLocalAccountStore} from '../server/local-account-store.mjs';
import {createAccountHandler} from '../lib/account-auth.mjs';

test('migration preserves existing password hashes and refuses tampered, incomplete or overwriting imports',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'workshop-import-')),filename=join(dir,'accounts.sqlite');
 const id=randomUUID(),name='existing-fixture',password='Original-password-123',salt='ab'.repeat(16);
 const rows=[{key:'users/'+createHash('sha256').update(name).digest('hex'),value:JSON.stringify({id,name,createdAt:1}),expires_at:null},
  {key:'credentials/'+id+'/0000000001',value:JSON.stringify({version:1,salt,passwordHash:pbkdf2Sync(password,salt,600000,32,'sha256').toString('hex'),recoveryHash:'cd'.repeat(32),algorithm:'pbkdf2-sha256',iterations:600000}),expires_at:null}];
 const snapshot={format:'workshop-account-snapshot-v1',rows,sha256:snapshotDigest(rows)};
 let store;
 try{
  assert.throws(()=>importSnapshot({...snapshot,sha256:'bad'},filename),/checksum/);assert.equal(existsSync(filename),false);
  const partial=[rows[0]];assert.throws(()=>importSnapshot({...snapshot,rows:partial,sha256:snapshotDigest(partial)},filename),/missing_accounts/);
  assert.equal(importSnapshot(snapshot,filename).rows,2);
  assert.throws(()=>importSnapshot(snapshot,filename),/EEXIST/);
  store=createLocalAccountStore(filename);const origin='https://linleework.linlee.com.cn';
  const response=await createAccountHandler()({env:{PUBLIC_SITE_URL:origin,ACCOUNT_STORE_ADAPTER:store},request:new Request(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name,password})})},'login');
  assert.equal(response.status,200);assert.equal((await response.json()).user.id,id);
 }finally{store?.close();rmSync(dir,{recursive:true,force:true})}
});
