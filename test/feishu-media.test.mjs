import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import JSZip from 'jszip';
import {mediaTicket,verifyMediaTicket,imageMime,createMediaHandler} from '../lib/feishu-media.mjs';
import {renderDocument} from '../lib/feishu-document.mjs';
import {parseSheetToken,readEmbeddedSheet,sheetCell} from '../lib/feishu-sheets.mjs';
import {sourceAppendix,includeSourcePages,resolvePageImage} from '../lib/source-pages.mjs';
import {buildPages,validatePages} from '../lib/briefing.mjs';import {createPptx} from '../lib/pptx.mjs';
const env={FEISHU_SESSION_SECRET:'ab'.repeat(32),PUBLIC_SITE_URL:'https://briefing.auspex-ai.cn'},session={token:'private-token',exp:Date.now()+600000};
test('media tickets reject tampering, expiry, other users and arbitrary URLs',()=>{
 const t=mediaTicket('imageTokenExamplee7e8b89c2',session,env);assert.equal(verifyMediaTicket(t,session,env),'imageTokenExamplee7e8b89c2');
 assert.equal(verifyMediaTicket(t+'x',session,env),null);assert.equal(verifyMediaTicket(t,{...session,token:'different'},env),null);
 assert.equal(verifyMediaTicket(mediaTicket('https://evil.example',session,env),session,env),null);
 assert.equal(verifyMediaTicket(mediaTicket('imageTokenExamplee7e8b89c2',{...session,exp:1},env),session,env),null);assert(!t.includes('private-token'));
});
test('media requires same-origin authenticated POST and rejects active content',async()=>{
 const handler=createMediaHandler({fetcher:()=>{throw new Error('must not fetch')}});
 assert.equal((await handler({request:new Request(env.PUBLIC_SITE_URL,{method:'POST',headers:{origin:env.PUBLIC_SITE_URL}}),env})).status,401);
 assert.equal((await handler({request:new Request(env.PUBLIC_SITE_URL,{method:'POST',headers:{origin:'https://evil.example'}}),env})).status,403);
 assert.equal(imageMime(Buffer.from('<svg><script>alert(1)</script></svg>')),null);assert.equal(imageMime(Buffer.from([255,216,255,0])),'image/jpeg');
});
test('images in ordinary table cells inherit row and preceding label and keep stable deduplicated ids',()=>{
 const text=(id,content)=>({block_id:id,text:{elements:[{text_run:{content}}]}});
 const blocks=[{block_id:'doc',block_type:1,children:['title','table','orphan-parent']},text('title','联名周边'),{block_id:'table',table:{cells:['c1','c2','c3','c4'],property:{column_size:2}}},{block_id:'c1',children:['t1']},{block_id:'c2',children:['t2']},{block_id:'c3',children:['img1']},{block_id:'c4',children:['img2']},text('t1','毛绒玩具'),text('t2','联名贴纸'),{block_id:'img1',image:{token:'Exampled682emnop'}},{block_id:'img2',image:{token:'Exampled682emnop'}},{block_id:'unreachable',image:{token:'unreachableImageToken'}}];
 const result=renderDocument(blocks,'doc');assert.equal(result.assets.length,1);assert.equal(result.imageCount,2);assert.match(result.assets[0].context,/毛绒玩具/);assert(result.tables[0].rows[1][0].includes(result.assets[0].id));assert.equal(result.sourceBlocks.filter(x=>x.type==='table').length,1);assert(!JSON.stringify(result).includes('unreachableImageToken'));
});
test('embedded worksheet reads formatted values, preserves zero, booleans and image cells',async()=>{
 assert.deepEqual(parseSheetToken('Examplee7e8b89c2_sheet1'),{spreadsheet:'Examplee7e8b89c2',sheet:'sheet1'});assert.throws(()=>parseSheetToken('https://evil.example'));
 const calls=[];const result=await readEmbeddedSheet({sheet:{token:'Examplee7e8b89c2_sheet1'}},async path=>{calls.push(path);if(path.includes('/float_images/'))return {items:[]};if(path.includes('/query'))return {sheets:[{sheet_id:'sheet1',title:'订货',grid_properties:{row_count:3,column_count:3}}]};assert.match(path,/valueRenderOption=FormattedValue/);return {revision:1,valueRange:{values:[['物料','数量','配图'],['海报',0,[{type:'image',fileToken:'imageTokenExamplee7e8b89c2'}]],[false,null,null]]}}});
 assert.equal(result.rows[1][1],'0');assert.equal(result.rows[2][0],'false');assert.equal(result.images.length,1);assert.equal(result.rows.length,3);assert.equal(calls.length,3);
});
test('embedded worksheet rejects revision changes and oversize without silent truncation',async()=>{
 let n=0;await assert.rejects(readEmbeddedSheet({sheet:{token:'Examplee7e8b89c2_s1'}},async path=>path.includes('/query')?{sheets:[{sheet_id:'s1',grid_properties:{row_count:201,column_count:1}}]}:{revision:++n,valueRange:{values:[]}}),/修改/);
 await assert.rejects(readEmbeddedSheet({sheet:{token:'Examplee7e8b89c2_s1'}},async()=>({sheets:[{sheet_id:'s1',grid_properties:{row_count:5000,column_count:1}}]})),/上限/);
});
test('source appendix retains long cells, wide tables and every source picture independently of AI choices',()=>{
 const assets=[{id:'img-0000000000000001',context:'周边图',image:'data:image/png;base64,x'}];
 const docs=[{title:'方案',assets,tables:[{id:'table',title:'订货表',rows:[['A','B','C','D','E','F'],['a','很长的原始数字说明'.repeat(20),'c','d','e','[图片:img-0000000000000001]']]}],sourceBlocks:[{type:'text',text:'不能遗漏的原文',title:'背景'},{type:'table',tableId:'table'}]}];
 const result=sourceAppendix(docs);assert.equal(result.filter(x=>x.layout==='source-image').length,1);assert.equal(result.filter(x=>x.table).length,2);assert(JSON.stringify(result).includes('不能遗漏的原文'));assert(JSON.stringify(result).includes('很长的原始数字说明'.repeat(20)));
 const pages=includeSourcePages(buildPages({briefing:{}},'项目'),docs);validatePages(pages);const pos=pages.findIndex(x=>x.source===10);assert.equal(pages[pos+1].source,11);assert.equal(pages.at(-1).source,28);
});
test('PPT appendix embeds and deduplicates actual images and keeps native editable tables',async()=>{
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1cAAAAASUVORK5CYII=';
 const assets=[{id:'img-0000000000000001',context:'样图',image,imageWidth:1,imageHeight:1}];
 const pages=buildPages({briefing:{}},'测试');pages.splice(-1,0,...sourceAppendix([{title:'原文',assets,sourceBlocks:[{type:'image',assetId:assets[0].id}]}]));pages[3].imageSourceId=assets[0].id;
 const bytes=await createPptx(await readFile('public/briefing-template.pptx'),pages.map(p=>resolvePageImage(p,assets)));const z=await JSZip.loadAsync(bytes);
 assert.equal(Object.keys(z.files).filter(x=>/^ppt\/media\/project-image-/.test(x)).length,1);
 const slide=await z.file(`ppt/slides/slide${pages.length-1}.xml`).async('string');assert.match(slide,/r:embed="rIdImg1"/);assert.match(slide,/原文配图/);
});

test('sheet image cells and merged header labels preserve their meaning',async()=>{
 const imgs=[];assert.match(sheetCell({type:'embed-image',fileToken:'imageTokenExamplee7e8b89c2'},imgs,'A1'),/表格图片/);assert.equal(imgs.length,1);
 const result=await readEmbeddedSheet({sheet:{token:'Examplee7e8b89c2_s1'}},async path=>path.includes('/float_images/')?{items:[{float_image_token:'floatImageExamplee7e8b89c2',range:'s1!B2'}]}:path.includes('/query')?{sheets:[{sheet_id:'s1',title:'费用表',grid_properties:{row_count:2,column_count:2},merges:[{start_row_index:0,end_row_index:1,start_column_index:0,end_column_index:2}]}]}:{revision:1,valueRange:{values:[['预算',null],['物料',100]]}});
 assert.deepEqual(result.rows[0],['预算','预算']);assert.equal(result.images[0].floating,true);
});

test('authorized image download follows only Feishu redirects and never forwards the user token to CDN',async()=>{
 const {startAuth,finishAuth,getSession}=await import('../lib/feishu-auth.mjs');
 const cfg={...env,FEISHU_ENABLED:'true',FEISHU_APP_ID:'test',FEISHU_APP_SECRET:'test'},origin=env.PUBLIC_SITE_URL;
 const start=await startAuth({request:new Request(origin+'/api/feishu/login',{method:'POST',headers:{origin}}),env:cfg});const state=new URL((await start.json()).url).searchParams.get('state');
 const cookies=r=>r.headers.getSetCookie().filter(c=>!c.includes('Max-Age=0')).map(c=>c.split(';')[0]).join('; ');
 const finish=await finishAuth({request:new Request(origin+'/api/feishu/callback?code=test&state='+state,{headers:{cookie:cookies(start)}}),env:cfg},{fetcher:async()=>Response.json({access_token:'secret-user-token',expires_in:7200})});
 const sessionRequest=new Request(origin,{headers:{cookie:cookies(finish)}}),ss=getSession(sessionRequest,cfg),ticket=mediaTicket('imageTokenExamplee7e8b89c2',ss,cfg);
 const request=()=>new Request(origin+'/api/feishu/media',{method:'POST',headers:{origin,cookie:cookies(finish)},body:JSON.stringify({ticket})});
 let calls=0;const handler=createMediaHandler({fetcher:async(url,options)=>{calls++;if(calls===1){assert.equal(options.headers.Authorization,'Bearer secret-user-token');return new Response(null,{status:302,headers:{Location:'https://internal-api-drive-stream.feishu.cn/image'}})}assert.equal(options.headers,undefined);return new Response(Buffer.from([255,216,255,0]))}});
 const response=await handler({request:request(),env:cfg});assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'image/jpeg');assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(calls,2);
 const malicious=createMediaHandler({fetcher:async()=>new Response(null,{status:302,headers:{Location:'https://evil.example/steal'}})});assert.equal((await malicious({request:request(),env:cfg})).status,502);
});

test('source appendix paginates short-line lists without losing items',()=>{
 const lines=Array.from({length:40},(_,i)=>`第${i+1}项：原文信息`);
 const pages=sourceAppendix([{title:'清单',sourceBlocks:[{type:'text',text:lines.join('\n\n'),title:'清单'}]}]);
 assert(pages.length>=3);assert.deepEqual(pages.flatMap(p=>p.fields[12].split('\n')),lines);
 for(const p of pages)assert(p.fields[12].split('\n').length<=14);
});
