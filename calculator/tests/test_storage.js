// Storage denial/quota and legacy upgrade preservation. No browser dependencies.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8');
const template=src('template.html');
const storageCode=template.slice(template.indexOf('const LS='),template.indexOf('const LS_KEY='));
const projects=src('projects.js');
const backupCode=projects.slice(projects.indexOf('const PROJ_UPGRADE_KEY='),projects.indexOf('function projState()'));
const projectKey='linlee-projects-v3',backupKey='linlee-before-v2-upgrade';
const original=JSON.stringify({format:'linlee-projects',projects:[{id:'legacy',materials:{version:3,inventory:{orange:123}}}]});
function fixture(mode){
  const data=new Map([[projectKey,original],['linlee-target-tool-v1','{"records":[1]}']]);
  const disk={getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(mode==='quota')throw Error('quota');data.set(k,String(v))},removeItem:k=>data.delete(k)};
  const ctx=vm.createContext({scratchStorage:null});
  Object.defineProperty(ctx,'localStorage',{get(){if(mode==='denied')throw Error('denied');return disk}});
  vm.runInContext(storageCode+`\nconst PROJ_KEY=${JSON.stringify(projectKey)};const projNow=()=>new Date().toISOString();\n`+backupCode,ctx);
  return {data,run:s=>vm.runInContext(s,ctx)};
}
let f=fixture('ok');
assert.equal(f.run('LS.memory'),undefined);
assert.equal(f.run('projWriteStore([{id:"upgraded",materials:{version:4}}])'),true);
assert.equal(JSON.parse(f.data.get(backupKey)).projectsRaw,original);
assert.equal(JSON.parse(f.data.get(backupKey)).toolRaw,'{"records":[1]}');
const firstBackup=f.data.get(backupKey);
f.run('projWriteStore([])');assert.equal(f.data.get(backupKey),firstBackup);
console.log('✓ Legacy originals backed up once before upgrade');

f=fixture('quota');
assert.equal(f.run('LS.memory'),true);
assert.equal(f.run(`LS.getItem(${JSON.stringify(projectKey)})`),original);
assert.equal(f.run('projWriteStore([{id:"session"}])'),true);
assert.equal(f.data.get(projectKey),original);
assert.equal(f.data.has(backupKey),false);
assert.equal(f.run('JSON.parse(LS.getItem(PROJ_KEY)).projects[0].id'),'session');
assert.equal(f.run('JSON.parse(LS.getItem(PROJ_UPGRADE_KEY)).projectsRaw'),original);
f.run('LS.removeItem(PROJ_KEY)');assert.equal(f.run('LS.getItem(PROJ_KEY)'),null);
assert.equal(f.data.get(projectKey),original);
console.log('✓ Full storage remains readable; edits/deletions stay in memory');

f=fixture('denied');
assert.equal(f.run('LS.memory'),true);
assert.equal(f.run('LS.getItem("missing")'),null);
f.run('LS.setItem("a",123)');assert.equal(f.run('LS.getItem("a")'),'123');
f.run('LS.removeItem("a")');assert.equal(f.run('LS.getItem("a")'),null);
console.log('✓ Denied storage does not prevent session use');

f=fixture('ok');
// Quota failure after the probe: backup must succeed before the project can be overwritten.
f.run('LS.setItem=()=>{throw Error("new quota failure")}');
assert.equal(f.run('projWriteStore([])'),false);
assert.equal(f.data.get(projectKey),original);
console.log('✓ Failed backup prevents destructive upgrade write');
console.log('PASS');
