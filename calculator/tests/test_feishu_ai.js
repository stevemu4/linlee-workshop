const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:'',hidden:false,textContent:'',innerHTML:'',focus(){},scrollIntoView(){}});return nodes.get(id)},notes=['merch','metrics','resources'].map(fsNote=>({dataset:{fsNote},value:'原摘录'}));
let resolve,request,saved=0;
const c=vm.createContext({URL,Date,AbortController,clearInterval(){},window:{addEventListener(){}},$:el,$$:()=>notes,esc:String,PROJ:{activeId:'p1'},projActive:()=>({id:'p1'}),companyAnalyze:(payload)=>{request=payload;return new Promise(r=>resolve=r)},projFlush:()=>{saved++;return true}});
vm.runInContext('const WORKSHOP_EMBEDDED = false;\n'+fs.readFileSync('src/feishu-core.js','utf8')+'\n'+fs.readFileSync('src/feishu.js','utf8'),c);
const run=s=>vm.runInContext(s,c);
run('FS.doc={title:"方案",text:"徽章200个",tables:[]};FS.kind="plan";FS.project="p1";');
const result={notes:{merch:'徽章200个（方案）',metrics:'',resources:''},missing:['预算未提供'],conflicts:[]};
(async()=>{
 let task=el('#fsAnalyze').onclick();assert.equal(request.mode,'extract');resolve(result);await task;assert.equal(notes[0].value,result.notes.merch);assert(el('#fsAnalysisInfo').textContent.includes('预算未提供'));assert.equal(saved,0);
 const serialized=run('JSON.stringify(fsCleanAnalysis(FS.analysis))');assert(serialized.includes('"method":"ai"'));
 task=el('#fsAnalyze').onclick();notes[0].value='手动修改';resolve(result);await task;assert.equal(notes[0].value,'手动修改');assert(el('#fsStatus').textContent.includes('未覆盖'));
 task=el('#fsAnalyze').onclick();run('fsClear();PROJ.activeId="p2"');resolve(result);await task;assert.equal(notes[0].value,'手动修改');assert.equal(run('FS.analysis'),null);
 console.log('PASS Feishu AI: explicit analysis/save, metadata, no overwrite on edits or project switch');
})().catch(e=>{console.error(e);process.exitCode=1});
