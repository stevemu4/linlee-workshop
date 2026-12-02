const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
async function verifyBridge(embedded, expectedOrigin){
 let tick,listener,popupUrl;
 const posts=[],popup={closed:false,postMessage:(...a)=>posts.push(a)};
 const c=vm.createContext({WORKSHOP_EMBEDDED:embedded,crypto:{randomUUID:()=> '12345678-1234-1234-1234-123456789012'},DOMException,Date,setInterval:f=>{tick=f;return 1},clearInterval(){},window:{location:{origin:expectedOrigin},open:url=>{popupUrl=url;return popup},addEventListener:(_,f)=>listener=f,removeEventListener(){listener=null}}});
 vm.runInContext(fs.readFileSync('src/company-ai.js','utf8'),c);
 const p=vm.runInContext('companyAnalyze({mode:"extract",sources:[{text:"资料"}]})',c);tick();assert.equal(posts[0][0].type,'linlee-ai-hello');
 assert.equal(new URL(popupUrl).origin,expectedOrigin);
 assert.equal(posts[0][1],expectedOrigin);
 const e={origin:expectedOrigin,source:popup,data:{id:'12345678-1234-1234-1234-123456789012',type:'linlee-ai-ready'}};
 listener({...e,origin:'https://evil.org'});listener({...e,source:{}});listener({...e,data:{...e.data,id:'wrong'}});assert.equal(posts.length,1);
 listener(e);listener(e);assert.equal(posts.length,2);assert.equal(posts[1][0].payload.sources[0].text,'资料');
 listener({...e,data:{...e.data,type:'linlee-ai-result',result:{notes:{merch:'测试'}}}});assert.equal((await p).notes.merch,'测试');assert.equal(listener,null);
}
(async()=>{
 await verifyBridge(false,'https://linleework.auspex-ai.cn');
 await verifyBridge(true,'https://linleework.linlee.com.cn');
 console.log('PASS company AI bridge: standalone and embedded origin/window/nonce, single dispatch, cleanup');
})().catch(e=>{console.error(e);process.exitCode=1});
