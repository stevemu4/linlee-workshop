import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import JSZip from 'jszip';
import {normalizeBriefing,buildPages,validatePages,importCalculator} from '../lib/briefing.mjs';import {createPptx,fitSize} from '../lib/pptx.mjs';import {handleGenerate} from '../lib/generate.mjs';import {resolvePageImage} from '../lib/source-pages.mjs';

// 虚构样本：结构对齐人工宣讲稿，内容不代表真实项目。
const input={briefing:{
  project:{short_name:'验证（测试IP）',level:'A级',launch_date:'11月20日',theme_title:'清爽上新',theme_subtitle:'副标题',theme_explanation:'使用正式项目资料生成门店执行宣讲。',store_scope_label:'大陆门店'},
  kv_image:'img-00000000000000aa',
  products:[{series:'测试系列',tier:'main',name:'测试柠檬茶',temps:'冷',ingredients:'柠檬、茶底',flavor:'清爽',size:'冷：约500ml',image:'img-00000000000000bb'},{series:'测试系列',tier:'main',name:'测试果茶',temps:'冷/热',ingredients:'果汁、茶底',flavor:'清爽',size:'冷：约500ml'},{series:'静默系列',tier:'secondary',name:'测试气泡水',ingredients:'青柠',flavor:'清爽',size:'冷：约600ml'}],
  serving_tips:['堂食需带杯套出餐','仅双杯送纸袋'],
  merch:{summary:['测试鸭（2款）','主题包材：杯套&纸袋'],zones:[{title:'测试鸭（2款）',items:[{name:'测试鸭A'},{name:'测试鸭B'}]},{title:'主题包材',items:[{name:'测试纸袋'}]}]},
  rhythm:{phases:[{name:'活动预热',dates:'11.17-11.19'},{name:'活动上线',dates:'11.20-11.26'},{name:'活动长尾',dates:'11.27起'}],store:['预热物料','正式上线','持续承接'],comms_channels:'自媒体：小红书 / 微博',comms:['悬念海报','上新长图','UGC'],market:[{headline:'新品造势',detail:'资讯号'},{headline:'集中爆发',detail:'长图'},{headline:'持续种草',detail:'实拍'}],promo:['小程序抽奖','双杯套餐',''],ops:['私域','加投','']},
  media_plans:[{title:'自媒体发布规划表（图文）',topics:'#测试话题#',columns:[{phase:'预热期',date:'11.17',time:'11:00'},{phase:'预热期',date:'11.18',time:'11:00'},{phase:'上线期',date:'11.20',time:'11:00'}],rows:[{label:'发布物料',cells:['预热kv','官宣kv','上新长图']}]}],
  kits:[{kit_name:'测试全家桶',tier:'常规-S级门店',total:'999元',items:[{name:'测试物料-01A',spec:'箱（10个）',qty:'2'},{name:'测试海报-01A',spec:'张',qty:'1'}]}],
  single_items:{items:[{name:'测试物料-01A',limit:'不限制购买',spec:'箱（10个）',storage:'冷藏',price:'54',yield:'67杯/箱'}],sale_time:'11月10日上午11点开售'},
  display:[{store_type:'常规门店',menu_release:'11月12日',display_from:'11月19日',items:['A-横幅*1']}],
  manual:{note:'',image:''},
  timeline:{nodes:[{date:'11.10',weekday:'周二',lines:['【总部】','项目宣讲会']},{date:'11.11',weekday:'周三',lines:['【区域营支+客服】','17:00-学习&活动公告下发','【供应链】','10:00-预售上架']}],launch:{date:'11.20',weekday:'周五'}},
  faq:{materials:'柠檬、茶底',kit_name:'测试全家桶',preheat_cutoff:'',launch_cutoff:'11月18日 18:30',training_online:'11月11日',menu_release:'11月12日',extra:[]},
  activity_products_and_operations:{forbidden:'套餐价格99元'}},
 pending_confirmations:[{field:'陈列图',question:'请补充门店陈列效果图'}],conflicts:[]};

test('normalization keeps the divider-only policy and drops operations content',()=>{const r=normalizeBriefing(input);assert.equal(r.section_policy.activity_products_and_operations,'divider_only');assert.equal(r.briefing.activity_products_and_operations,undefined);assert.equal(r.schema_version,'2.0');assert.throws(()=>normalizeBriefing({}))});

test('pages follow the human briefing structure without continuation pages or appendix by default',()=>{
  const p=buildPages(input,'验证项目'),src=p.map(x=>x.source);
  assert.deepEqual(src.slice(0,5),[1,2,3,4,5]);assert.ok(src.includes(6)&&src.includes(7)&&src.includes(8)&&src.includes(9));
  const i=src.indexOf(10);assert.equal(src[i+1],11);assert.equal(src.filter(x=>x===10).length,1);
  assert.ok(!p.some(x=>x.sourceAppendix));assert.ok(!p.some(x=>/续页|补充说明|下一步/.test(x.title)));assert.ok(p.length<=26,`页数 ${p.length}`);
  validatePages(p);assert.throws(()=>validatePages(p.map(x=>x.source===10?{...x,fields:{4:'正文'}}:x)));
  const kit=p.find(x=>x.title==='全家桶订购明细');assert.equal(kit.tables[0].rows[1][0].rowSpan,2);assert.equal(kit.tables[0].rows[2][0],null);
  const product=p.find(x=>x.source===6);assert.deepEqual(product.tables[0].rows[3][1],{t:'清爽',span:2});assert.equal(product.pictures.length,2);
  const faq=p.find(x=>x.source===27).fields['12'];assert.match(faq,/\*\*11月18日 18:30\*\*/);assert.doesNotMatch(faq,/预热活动名单/);
  assert.equal(p.find(x=>x.source===2).fields['3'],'验证（测试IP）上新项目\n宣讲会文件');
});

test('missing required content is marked once and optional pages are skipped',()=>{
  const p=buildPages({briefing:{project:{short_name:'空项目'}}},'空项目'),src=p.map(x=>x.source);
  for(const s of [7,8,9,22,24])assert.ok(!src.includes(s),`不应出现模板页 ${s}`);
  assert.match(p.find(x=>x.source===5).fields['10'],/待确认/);validatePages(p);
});

test('appendix is optional',()=>{const imports=[{title:'原文',sourceBlocks:[{type:'text',title:'正文',text:'原文段落'}],tables:[],assets:[]}];const without=buildPages(input,'验证项目',{imports}),withA=buildPages(input,'验证项目',{imports,appendix:true});assert.ok(withA.length>without.length);assert.equal(withA.at(-1).source,28);assert.ok(withA.some(x=>x.sourceAppendix))});

test('calculator import keeps stable IDs, including same names',()=>{const p=importCalculator({format:'linlee-projects',projects:[{id:'a',target:{name:'同名',launch:'2026-11-20'}},{id:'b',target:{name:'同名'}}]});assert.deepEqual(p.map(x=>x.id),['a','b'])});

test('text fitting shrinks long copy instead of splitting pages',()=>{assert.equal(fitSize('短句',300,40,14,8),14);assert.ok(fitSize('很长的主题说明'.repeat(40),497,98,12,8)<12)});

test('PPT export keeps editable merged tables, pictures, placeholders and no stale template text',async()=>{
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1cAAAAASUVORK5CYII=';
  const assets=[{id:'img-00000000000000aa',image,imageWidth:1,imageHeight:1}];
  const pages=buildPages(input,'验证项目');const bytes=await createPptx(await fs.readFile('public/briefing-template.pptx'),pages.map(p=>resolvePageImage(p,assets)),{projectName:'验证项目',sourceNames:['虚构验收材料']});
  const zip=await JSZip.loadAsync(bytes);const slides=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n));assert.equal(slides.length,pages.length);
  let all='';for(const name of slides)all+=await zip.file(name).async('string');
  assert.doesNotMatch(all,/桃子|桃桃|鹅鸭|蜜桃|1843|联名键帽|套餐价格99/);assert.match(all,/<a:tbl>/);assert.match(all,/测试柠檬茶/);
  assert.match(all,/gridSpan="2"/);assert.match(all,/rowSpan="2"/);assert.match(all,/vMerge="1"/);
  assert.match(all,/待补图 · /);assert.match(all,/r:embed="rIdImg1"/);assert.match(all,/扩展文字 z0/);assert.match(all,/测试鸭A/);
  assert.match(all,/C00000[\s\S]{0,400}11月18日 18:30/);
  assert.equal(Object.keys(zip.files).filter(x=>/^ppt\/media\/project-image-/.test(x)).length,1);
  await fs.mkdir('../template-qa/output',{recursive:true});await fs.writeFile('../template-qa/output/sample.pptx',bytes);
});

test('generation endpoint needs no login and excludes operations output',async()=>{const req=()=>new Request('https://test/api/generate',{method:'POST',body:JSON.stringify({source:'测试材料'.repeat(8)})});assert.equal((await handleGenerate(req(),{},{})).status,503);const response=await handleGenerate(req(),{DEEPSEEK_API_KEY:'test'},{fetcher:async()=>Response.json({choices:[{message:{content:JSON.stringify(input)}}]})});assert.equal(response.status,200);const body=await response.json();assert.equal(body.result.briefing.activity_products_and_operations,undefined);assert.equal(body.result.briefing.products[0].name,'测试柠檬茶')});


test('FAQ never invents participation policy, deadline time or training platform',()=>{
 const empty=buildPages({briefing:{}},'空项目').find(p=>p.source===27).fields['12'];
 assert.doesNotMatch(empty,/全部平台|23:59|过时不候|林里研习社|总部根据|全家桶/);
 const b=structuredClone(input);b.briefing.faq.launch_cutoff='11月18日';b.briefing.faq.participation_rule='仅主题店参与；采购指定物料';b.briefing.faq.training_rule='在测试培训平台完成课程';
 const faq=buildPages(b,'测试').find(p=>p.source===27).fields['12'];
 assert.match(faq,/仅主题店参与；采购指定物料/);assert.match(faq,/测试培训平台/);assert.doesNotMatch(faq,/23:59|全部平台|过时不候/);
});

test('operations are also removed from marketing rhythm',()=>{
 const r=normalizeBriefing(input);assert.equal(r.briefing.rhythm.ops,undefined);assert.equal(r.briefing.rhythm.promo,undefined);
 const page=buildPages(input,'测试').find(p=>p.source===9);assert.doesNotMatch(JSON.stringify(page),/运营活动|双杯套餐|小程序抽奖|加投/);for(const id of ['8','9','10','11','12','13','14','15','16','17'])assert.ok(page.remove.includes(id));
});

test('theme-only display is never placed in normal-store image slot',()=>{
 const b=structuredClone(input);b.briefing.display=[{store_type:'主题店',items:['主题店独有立牌'],image:'img-00000000000000cc'}];
 const pages=buildPages(b,'测试'),normal=pages.find(p=>p.source===23),theme=pages.find(p=>p.source===24);
 assert.equal(normal.pictures[0].imageSourceId,'');assert.doesNotMatch(normal.fields['7'],/独有立牌/);assert.equal(theme.pictures[0].imageSourceId,'img-00000000000000cc');assert.match(theme.fields['15'],/独有立牌/);
});

test('all merchandise and timeline nodes survive business pagination',()=>{
 const b=structuredClone(input);b.briefing.merch.zones=[{title:'九款周边',items:Array.from({length:9},(_,i)=>({name:`周边-${i+1}`}))}];
 b.briefing.timeline.nodes=Array.from({length:7},(_,i)=>({date:`11.${i+1}`,lines:[`动作-${i+1}`]}));
 const pages=buildPages(b,'测试');assert.equal(pages.filter(p=>p.source===8).flatMap(p=>p.pictures).length,9);assert.equal(pages.filter(p=>p.source===26).length,2);
 for(let i=1;i<=7;i++)assert.ok(pages.some(p=>Object.values(p.fields).includes(`动作-${i}`)));
 b.briefing.merch.zones=[];assert.ok(buildPages(b,'测试').some(p=>p.source===8));
});

test('same-named main and secondary product groups remain distinct',()=>{
 const b=structuredClone(input);b.briefing.products[2].series=b.briefing.products[0].series;
 const pages=buildPages(b,'测试'),main=pages.find(p=>p.source===6),secondary=pages.find(p=>p.source===7);
 assert.ok(main&&secondary);assert.match(JSON.stringify(main.tables),/测试柠檬茶/);assert.doesNotMatch(JSON.stringify(main.tables),/测试气泡水/);assert.match(JSON.stringify(secondary.tables),/测试气泡水/);
});

test('oversized factual fields fail explicitly instead of being silently truncated',()=>{
 const b=structuredClone(input);b.briefing.kits[0].items[0].spec='超长规格'.repeat(20);assert.throws(()=>normalizeBriefing(b),/未截断/);
 b.briefing.kits=[];b.briefing.products=Array.from({length:37},()=>({name:'产品'}));assert.throws(()=>normalizeBriefing(b),/未截断/);assert.throws(()=>normalizeBriefing({briefing:null}),/不完整/);
});

test('legacy THANKS field restores but chapter bodies are still forbidden',()=>{
 const pages=buildPages(input,'测试');pages.at(-1).fields={'3':'THANKS'};assert.equal(validatePages(pages),true);
 pages.find(p=>p.source===10).fields={'3':'正文'};assert.throws(()=>validatePages(pages),/章节页/);
});

test('generation rejects misaligned media cells and clears unknown image references',async()=>{
 const req=()=>new Request('https://test/api/generate',{method:'POST',body:JSON.stringify({source:'测试材料'.repeat(8),imageCatalog:[{id:'img-00000000000000aa'}]})});
 let payload=structuredClone(input);
 const fetcher=async()=>Response.json({choices:[{message:{content:JSON.stringify(payload)}}]});
 let response=await handleGenerate(req(),{DEEPSEEK_API_KEY:'test'},{fetcher});assert.equal(response.status,200);
 const {result}=await response.json();assert.equal(result.briefing.kv_image,'img-00000000000000aa');assert.equal(result.briefing.products[0].image,'');assert.ok(result.pending_confirmations.some(p=>p.field==='方案配图'));
 payload.briefing.media_plans[0].rows[0].cells.pop();response=await handleGenerate(req(),{DEEPSEEK_API_KEY:'test'},{fetcher});assert.equal(response.status,502);assert.match((await response.json()).error,/列数不一致/);
});

test('dense media matrices paginate by dates and platform rows without losing cells',async()=>{
 const b=structuredClone(input),m=b.briefing.media_plans[0];
 m.columns=Array.from({length:15},(_,i)=>({phase:'预热期',date:`11.${i+1}`,time:'11:00'}));
 m.rows=Array.from({length:8},(_,i)=>({label:`平台-${i+1}`,cells:Array.from({length:15},(_,j)=>`单元格-${i+1}-${j+1}：发布本次新品与联名周边的组合介绍图文，展示产品细节并配合当日项目主题进行内容说明`)}));
 const pages=buildPages(b,'密集排期'),media=pages.filter(p=>p.source===12);
 assert.equal(media.length,8);
 const cells=media.flatMap(p=>p.tables[0].rows.flat()).filter(v=>typeof v==='string');
 for(const row of m.rows)for(const cell of row.cells)assert.equal(cells.filter(v=>v===cell).length,1);
 await createPptx(await fs.readFile('public/briefing-template.pptx'),pages);
});

test('unrenderable edited text is reported with page context instead of exported cropped',async()=>{
 const pages=buildPages(input,'超长编辑测试');pages.find(p=>p.source===9).fields['59']='超长传播内容'.repeat(150);
 const template=await fs.readFile('public/briefing-template.pptx');
 await assert.rejects(()=>createPptx(template,pages),/营销节奏.*文字过多/);
});

test('realistic multi-line store actions use the space freed by operations rows',async()=>{
 const b=structuredClone(input);b.briefing.rhythm.store=['配合发布主题预热海报，突出产品与主题周边的细节；门店按核准资料做好物料准备，并在上线前完成学习。','新品和配图同步上线，主题门店完成装扮，按项目要求检查陈列物料。','持续展示产品与周边，配合主题内容发布。'];
 b.briefing.rhythm.market[0].detail='主题产品、周边与门店内容协同发布，延续项目话题';
 const pages=buildPages(b,'长动作验收');assert.equal(pages.find(p=>p.source===9).boxes['50'][3],80);
 await createPptx(await fs.readFile('public/briefing-template.pptx'),pages);
});
