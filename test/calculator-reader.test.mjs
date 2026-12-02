import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync(new URL('../feishu-reader/core.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('../feishu-reader/reader.js',import.meta.url),'utf8');
test('calculator popup binds exact opener, origin and nonce; returns no tickets or tokens',async()=>{
 let listener;const nodes={},posts=[],calls=[],opener={closed:false,postMessage:(...args)=>posts.push(args)};
 const url='https://test.feishu.cn/docx/Examplea18b1';
 const c=vm.createContext({URL,AbortSignal,location:{hash:'#12345678-1234-1234-1234-123456789012'},opener,document:{getElementById:id=>nodes[id]||=( {textContent:'',disabled:true})},window:{addEventListener:(_,fn)=>listener=fn},fetch:async(path,opts)=>{calls.push([path,opts]);return{ok:true,json:async()=>path.endsWith('session')?{configured:true,connected:true}:{title:'计划',url,text:'周边：杯套',tables:[],assets:[{ticket:'secret'}],token:'secret'}}}});
 vm.runInContext(source,c);
 const event={origin:'https://linlee.auspex-ai.cn',source:opener,data:{type:'linlee-feishu-request',id:c.location.hash.slice(1),url}};
 listener({...event,origin:'https://evil.org'});listener({...event,source:{}});listener({...event,data:{...event.data,id:'wrong'}});assert.equal(calls.length,0);
 listener(event);await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);assert.equal(nodes.read.disabled,false);assert.equal(posts.length,0);
 listener({...event,data:{...event.data,url:'https://evil.org'}});await nodes.read.onclick();
 assert.equal(calls.length,2);assert.equal(JSON.parse(calls[1][1].body).url,url);assert.equal(posts[0][1],event.origin);assert(!JSON.stringify(posts).includes('secret'));
 await nodes.read.onclick();assert.equal(calls.length,2);assert.equal(posts.length,1);
});
