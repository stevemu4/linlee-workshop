import {env} from 'cloudflare:workers';
import {handleAdminStore} from './admin';
export const dynamic='force-dynamic';
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Sites keeps this entire service owner-private. EdgeOne uses the server-only
// OAI-Sites-Authorization credential; there is no public database endpoint.
export async function POST(request:Request){
 try{
  if(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'origin'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'content_type'},415);
  const text=await request.text();if(text.length>32768)return reply({error:'size'},413);
  const input=JSON.parse(text);
  const {op,key,prefix,value,onlyIfNew,max,expiresAt}=input;
  // Migration freeze: all old workshop deployments share this store. Keep reads
  // for export/rollback but refuse every write before touching the database.
  if(!['get','list','adminUsers','adminUsage'].includes(op))return reply({error:'account_store_migrating'},503);
  if(!env.DB)return reply({error:'store_unavailable'},503);
  const db=env.DB.withSession('first-primary'),now=Date.now();
  if(['adminUsers','adminAccess','adminUsage'].includes(op))return await handleAdminStore(db,op,input);
  if(!['get','set','delete','list','reserve'].includes(op))return reply({error:'operation'},400);
  const path=op==='list'?prefix:key;
  if(typeof path!=='string'||!path.length||path.length>240||!/^[-a-zA-Z0-9_/]+$/.test(path))return reply({error:'key'},400);
  if(op==='get'){const row=await db.prepare('SELECT value FROM account_records WHERE key = ? AND (expires_at IS NULL OR expires_at > ?)').bind(key,now).first<{value:string}>();return reply({value:row?JSON.parse(row.value):null})}
  if(op==='list'){const rows=await db.prepare('SELECT key FROM account_records WHERE key >= ? AND key < ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY key').bind(prefix,prefix+'\uffff',now).all<{key:string}>();return reply({blobs:rows.results})}
  if(op==='delete'){await db.prepare('DELETE FROM account_records WHERE key = ?').bind(key).run();return reply({ok:true})}
  if(op==='reserve'){
   if(!key.startsWith('limits/')||!Number.isInteger(max)||max<1||max>1000||!Number.isFinite(expiresAt)||expiresAt<now||expiresAt>now+86400000)return reply({error:'limit'},400);
   const row=await db.prepare('INSERT INTO account_records(key,value,expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE CAST(value AS INTEGER) < ? RETURNING value').bind(key,'1',expiresAt,max).first();
   return reply({reserved:!!row});
  }
  if(value===undefined)return reply({error:'value'},400);
  const expiry=key.startsWith('sessions/')&&Number.isFinite(value?.expiresAt)?value.expiresAt
    :key.startsWith('usage/')?now+90*86400000:null;
  const sql=onlyIfNew?'INSERT INTO account_records(key,value,expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING':'INSERT INTO account_records(key,value,expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, expires_at=excluded.expires_at';
  const result=await db.prepare(sql).bind(key,JSON.stringify(value),expiry).run();
  if(!result.meta.changes)return reply({code:'PRECONDITION_FAILED'},409);
  // Bounded removal affects expired temporary records only, never user credentials.
  await db.prepare('DELETE FROM account_records WHERE key IN (SELECT key FROM account_records WHERE expires_at <= ? ORDER BY expires_at LIMIT 100)').bind(now).run();
  return reply({ok:true});
 }catch{return reply({error:'store_unavailable'},503)}
}
