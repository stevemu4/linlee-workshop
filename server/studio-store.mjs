import {DatabaseSync} from 'node:sqlite';
import {chmodSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

export const defaults={baseUrl:'https://api.openai.com/v1',sol:'gpt-6.2-sol',astra:'gpt-6.2-astra',imageModel:'gpt-image-2.5-flare',enabled:false,revision:'initial'};
const modelId=/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/;
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{studioStatus:status})};
export function createStudioStore(filename){
  const db=new DatabaseSync(filename);
  if(filename!==':memory:')chmodSync(filename,0o600);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS studio_config(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS studio_turn(id TEXT PRIMARY KEY,owner TEXT NOT NULL,revision TEXT NOT NULL,response TEXT,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS studio_image(id TEXT PRIMARY KEY,turn TEXT NOT NULL,bytes BLOB NOT NULL);
    CREATE INDEX IF NOT EXISTS by_turn ON studio_image(turn);`);
  const read=()=>JSON.parse(db.prepare('SELECT value FROM studio_config WHERE id=1').get()?.value||'null')||{...defaults,key:''};
  function describe(){const {key,...config}=read();return {...config,hasKey:!!key}}
  function save(input){
    db.exec('BEGIN IMMEDIATE');
    try{
      const old=read();
      if(input.revision!==old.revision)fail('配置已更新，请刷新后再保存。',409);
      let url;try{url=new URL(input.baseUrl)}catch{fail('请输入有效的 HTTPS 接口地址。')}
      if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.href.length>500)fail('接口地址须为 HTTPS，不含账号、查询参数或片段。');
      const baseUrl=url.href.replace(/\/+$/,'').replace(/\/responses$/,'');
      if(typeof input.enabled!=='boolean'||![input.sol,input.astra,input.imageModel].every(s=>typeof s==='string'&&modelId.test(s)))fail('请填写有效的模型 ID。');
      if(typeof input.key!=='string'||input.key.length>2048||/[^\x21-\x7e]/.test(input.key))fail('Key 格式无效。');
      if(baseUrl!==old.baseUrl&&old.key&&!input.key&&!input.clearKey)fail('更换接口地址时，请重新填写该接口的 Key。');
      const key=input.clearKey?'':input.key||old.key;
      if(input.enabled&&!key)fail('启用 API 前请填写 Key。');
      const config={baseUrl,key,enabled:input.enabled,sol:input.sol,astra:input.astra,imageModel:input.imageModel,revision:randomUUID()};
      db.prepare('INSERT OR REPLACE INTO studio_config(id,value) VALUES(1,?)').run(JSON.stringify(config));
      db.exec('COMMIT');return describe();
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  function saveTurn(owner,revision,response,images){
    const id=randomUUID(),imageIds=[];
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare('INSERT INTO studio_turn VALUES(?,?,?,?,?)').run(id,owner,revision,response,Date.now());
      for(const bytes of images){const imageId=randomUUID();db.prepare('INSERT INTO studio_image VALUES(?,?,?)').run(imageId,id,bytes);imageIds.push(imageId)}
      db.exec('COMMIT');return {id,imageIds};
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  return {read,describe,save,saveTurn,
    parent:(id,owner,revision)=>db.prepare('SELECT response FROM studio_turn WHERE id=? AND owner=? AND revision=?').get(id,owner,revision),
    image:(id,owner)=>db.prepare('SELECT bytes FROM studio_image i JOIN studio_turn t ON t.id=i.turn WHERE i.id=? AND t.owner=?').get(id,owner)?.bytes,
    close:()=>db.close()};
}
