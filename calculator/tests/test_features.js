// 逐个功能点过一遍：两种算法（按单品、衰减曲线）、生产旧项目保留、按单品、单品异常日、回测、自定义天数、曲线三视图和悬停、导出、记录查看/载入/删除/恢复、
// 对标库修改/手动添加/删除、导入项目表、历史达成、编辑/删除项目、图片识别（模拟 DeepSeek 返回）、两个标签页冲突。
// 用法：XLSX_LOCAL=…/xlsx.full.min.js node tests/test_features.js [截图目录]
const {chromium}=require('playwright'),path=require('path'),fs=require('fs');
const URL='file://'+path.join(__dirname,'..','dist','index.html'),SHOT=process.argv[2];
let ok=true;const check=(n,c,d='')=>{console.log((c?'✓ ':'✗ ')+n+(c?'':'  '+d));if(!c)ok=false};
const buf=(p,name,type)=>({name:name||path.basename(p),mimeType:type||'application/octet-stream',buffer:fs.readFileSync(p)});
(async()=>{
  const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1360,height:900},acceptDownloads:true});
  const p=await ctx.newPage();const errs=[];
  p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/cdnjs|ERR_|deepseek/.test(m.text()))errs.push(m.text())});
  p.on('dialog',d=>d.accept());
  if(process.env.XLSX_LOCAL)await ctx.route(/cdnjs\.cloudflare\.com\/.*xlsx/,r=>r.fulfill({path:process.env.XLSX_LOCAL,contentType:'application/javascript'}));
  await p.goto(URL);await p.waitForTimeout(300);
  // 正式站旧项目和记录继续留在同一个存储键。旧记录保留原口径。
  await p.evaluate(()=>{
    const project=projCreate({name:'老项目',level:'A',tag:'纯产品',launch:'2026-12-10'});
    project.target.method='curve';project.target.sel=DATA.slice(0,2).map(x=>x.id);
    projInsert(project);projApply(project);
    const record=makeSnapshot();record.params.method='cups';store.records=[record];save();
    const documents=[{kind:'plan',document:{title:'旧方案',url:'https://example.feishu.cn/docx/Examplea18b1',text:'保留这份资料',tables:[]}}];
    projWriteStore([{...project,target:{...project.target,method:'actual',fullSell:undefined},documents}]);
  });
  await p.reload();await p.waitForTimeout(300);
  check('升级保留旧项目、历史记录、飞书资料与原备货口径',await p.evaluate(()=>S.name==='老项目'&&S.method==='curve'&&!S.fullSell&&projActive().documents[0].document.title==='旧方案'&&validateBackup({format:'linlee-target-records',version:1,records:store.records})[0].params.method==='cups'&&projReadStore()[0].target.method==='actual'));
  await p.click('#fsOpen');await p.click('[data-fs-saved="plan"]');
  check('线上保留的飞书入口可打开旧方案',await p.textContent('#fsTitle')==='方案 · 旧方案');
  await p.evaluate(()=>{localStorage.removeItem(PROJ_KEY);localStorage.removeItem(LS_KEY)});
  await p.reload();await p.waitForTimeout(300);
  await p.fill('#cName','功能巡检');await p.click('input[name=cLevel][value=S] + span');await p.click('input[name=cTag][value=IP联名] + span');await p.fill('#cLaunch','2026-12-10');await p.keyboard.press('Escape');
  await p.click('#createForm button[type=submit]');await p.waitForTimeout(400);
  const target=()=>p.evaluate(()=>compute().target);
  // 两种算法：新建默认按单品，推荐对标后自动带入单品
  check('只剩两个算法：按单品、衰减曲线',await p.$$eval('#method [data-m]',b=>b.map(x=>x.dataset.m).join())==='sku,curve');
  check('新建项目默认按单品、满在售，先让人选产品',await p.evaluate(()=>S.method==='sku'&&S.fullSell&&S.products.length===0)&&/先加本次产品/.test(await p.textContent('#hero')));
  await p.evaluate(()=>{S.products=[{name:'测试款',ref:skuKey(DATA.find(x=>S.sel.has(x.id)&&(x.skuCups||[]).length),DATA.find(x=>S.sel.has(x.id)&&(x.skuCups||[]).length).skuCups[0]),price:null,anchor:''}];renderAll()});
  const t1=await target();
  await p.click('#method [data-m=curve]');const t2=await target();
  check('两种算法都出数且不同',t1>0&&t2>0&&t1!==t2,[t1,t2].join(' / '));
  // 下面权重、回测这些在曲线法下测
  // 自定义天数
  await p.fill('#pN','10');await p.dispatchEvent('#pN','change');await p.waitForTimeout(100);
  check('自定义 10 天，天数表多出一列',await p.evaluate(()=>S.N===10&&!!document.querySelector('#horizon th[data-n="10"].on')));
  await p.click('#horizon th[data-n="7"]');
  // 参数校验
  await p.fill('#pRate','0');await p.waitForTimeout(100);
  check('参与率 0 给出提示，不出结果',/参与率/.test(await p.textContent('#hero')));
  await p.fill('#pRate','80');await p.waitForTimeout(100);
  check('参与率 80% → 动销门店按比例',await p.evaluate(()=>compute().nowStores===Math.round(S.stores*.8)));
  await p.fill('#pRate','100');
  // 回测
  await p.click('#moreBox summary');
  const backId=await p.evaluate(()=>DATA.find(x=>x.name==='鹅鸭杀联名项目').id);
  await p.selectOption('#pBack',backId);await p.waitForTimeout(150);
  check('回测对照显示达成率，且对照项目不能再当对标',/回测对照/.test(await p.textContent('#hero'))&&await p.evaluate(id=>!compute().rows.some(r=>r.p.id===id),backId));
  await p.selectOption('#pBack','');
  // 权重要写理由
  await p.fill('#benchSettings [data-weight]','2');await p.dispatchEvent('#benchSettings [data-weight]','change');await p.waitForTimeout(100);
  check('改权重后提示写调整理由',/调整理由/.test(await p.textContent('#warnLine')));
  await p.click('#saveRecord');check('没写理由不能保存',/理由/.test(await p.textContent('.toast')));
  await p.fill('#pAdjustReason','第一个对标更像');await p.click('#saveRecord');await p.waitForTimeout(100);
  check('写了理由能保存',/已保存/.test(await p.textContent('.toast')));
  // 曲线三视图 + 悬停
  for(const v of ['daily','average','cum']){await p.click(`#chartMode [data-view=${v}]`);await p.waitForTimeout(80)}
  await p.$eval('#chart',e=>e.scrollIntoView({block:'center'}));await p.waitForTimeout(100);const box=await p.$('#hit').then(h=>h.boundingBox());await p.mouse.move(box.x+box.width*.3,box.y+box.height/2);await p.waitForTimeout(80);
  check('三种曲线视图切换正常，悬停有提示',await p.isVisible('#tip')&&/第 \d+ 天/.test(await p.textContent('#tip')));
  // 导出
  const [csv]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>{document.querySelector('.menu').open=true;document.querySelector('#exportCsv').click()})]);
  console.log('  csv:',await csv.suggestedFilename(),fs.readFileSync(await csv.path(),'utf8').slice(0,80));check('导出 CSV',fs.readFileSync(await csv.path(),'utf8').includes('功能巡检'));
  const [png]=await Promise.all([p.waitForEvent('download',{timeout:10000}),p.evaluate(()=>document.querySelector('#exportPng').click())]);
  console.log('  png:',await png.suggestedFilename(),fs.statSync(await png.path()).size);check('导出方案图片',fs.statSync(await png.path()).size>20000);
  // 记录：查看、载入、删除
  await p.click('.tab[data-tab=records]');
  await p.click('[data-act=view]');check('记录可以查看',/功能巡检/.test(await p.textContent('#recordDetail')));
  await p.evaluate(()=>{S.N=30;renderAll()});await p.click('[data-act=load]');await p.waitForTimeout(200);
  check('载入记录回到原项目和原参数',await p.evaluate(()=>S.N===7&&currentTab==='calc'&&projReadStore().length===1));
  // 备份 → 删除 → 恢复
  await p.click('.tab[data-tab=records]');
  const [bk]=await Promise.all([p.waitForEvent('download'),p.click('#backupRecords')]);const bkPath=await bk.path();
  await p.click('[data-act=delete]');check('删除记录',await p.evaluate(()=>store.records.length===0));
  await p.setInputFiles('#restoreRecords',buf(bkPath,'backup.json','application/json'));await p.waitForTimeout(300);
  check('从备份恢复记录',await p.evaluate(()=>store.records.length===1),await p.textContent('#recordStatus'));
  // 对标库：改级别、改门店、手动添加、删除
  await p.click('.tab[data-tab=lib]');
  const firstId=await p.evaluate(()=>DATA[0].id);
  await p.selectOption(`#libTbl select[data-ov=level][data-id="${firstId}"]`,'B');await p.waitForTimeout(100);
  check('对标库改级别会保存',await p.evaluate(id=>DATA.find(x=>x.id===id).level==='B'&&store.overrides[id].level==='B',firstId));
  await p.fill('#aName','测试老项目');await p.fill('#aDate','2025-07-10');await p.keyboard.press('Escape');await p.fill('#a7','3000000');await p.fill('#a30','8000000');await p.click('#addForm button[type=submit]');await p.waitForTimeout(150);
  check('手动添加对标',await p.evaluate(()=>DATA.some(x=>x.name==='测试老项目'&&x.src==='手动添加')));
  await p.click('#libTbl [data-del]');await p.waitForTimeout(100);
  check('删除手动对标',await p.evaluate(()=>!DATA.some(x=>x.name==='测试老项目')));
  await p.click('#resetEdits');check('清除修改',await p.evaluate(id=>DATA.find(x=>x.id===id).level!=='B',firstId));
  // 导入项目表
  if(process.env.XLSX_LOCAL){
    await p.setInputFiles('#impFile',buf(path.join(__dirname,'..','data','raw','产品营销数据_2026-10-29.xlsx')));await p.waitForTimeout(1500);
    check('导入《产品营销数据》',/读了 \d+ 个项目/.test(await p.textContent('#impMsg')),await p.textContent('#impMsg'));
    check('导入后 BI 曲线不变',await p.evaluate(()=>{const a=DATA.find(x=>x.name==='鹅鸭杀联名项目'),o=BUILTIN.projects.find(x=>x.name==='鹅鸭杀联名项目');return JSON.stringify(a.pts)===JSON.stringify(o.pts)}));
    await p.click('#resetImport');
  }
  // 历史达成、口径
  await p.click('.tab[data-tab=hist]');check('历史达成有数据',await p.$$eval('#histTbl tbody tr',r=>r.length)>5);
  await p.click('.tab[data-tab=data]');check('口径页列出修正',await p.$$eval('#fixList li',r=>r.length)>3);
  // 图片识别：模拟 DeepSeek 返回
  await p.route('https://api.deepseek.com/**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({recipe:[{drink:'测试冰茶',name:'柠檬片',spu:'',amount:'3',unit:'个',temp:'冷',note:''}],specs:[{name:'柠檬片',spu:'',storage:'冷藏',pack:'100个/袋',incoming:'10',selling:'2',yield:'',loss:''}],warnings:['柠檬片保质期没看清']})}}]})}));
  await p.click('.tab[data-tab=materials]');await p.click('#ocrOpen');
  await p.click('#ocrRun');check('没填 Key 会提示',/API Key/.test(await p.textContent('#ocrStatus')));
  await p.fill('#ocrKey','sk-test');
  const png1=Buffer.from('89504E470D0A1A0A0000000D4948445200000001000000010806000000','hex');
  await p.setInputFiles('#ocrFile',{name:'t.png',mimeType:'image/png',buffer:Buffer.concat([png1,Buffer.alloc(64)])});await p.waitForTimeout(100);
  await p.click('#ocrRun');await p.waitForTimeout(500);
  check('识别结果先给预览，不直接写入',await p.isVisible('#ocrReview')&&await p.evaluate(()=>M.recipe.length===0));
  await p.click('#ocrApply');await p.waitForTimeout(200);
  check('确认后写入，Key 不进项目数据',await p.evaluate(()=>M.recipe.length===1&&M.specs.length===1&&!JSON.stringify(projReadStore()).includes('sk-test')));
  check('“个”单位的原料也能算',await p.evaluate(()=>matLast.rows[0].demand>0),await p.evaluate(()=>JSON.stringify(matLast.rows[0].notes)));
  // 编辑项目：改上线日期，倒计时跟着变
  await p.click('#projEdit');await p.click('#eLaunch');await p.waitForTimeout(100);await p.keyboard.press('Escape');check('编辑弹窗里按 Esc 只关日历，不关弹窗',await p.isVisible('#editDialog')&&await p.isHidden('#datePicker'));await p.fill('#eLaunch','2026-11-20');await p.click('#editForm button[type=submit]');await p.waitForTimeout(200);
  check('改上线日后项目条和原料日期跟着变',/11月20日/.test(await p.textContent('#stripDate'))&&await p.evaluate(()=>matLast.launch==='2026-11-20'));
  // 两个标签页同时改同一个项目
  await p.waitForTimeout(600);
  const p2=await ctx.newPage();await p2.goto(URL);await p2.waitForTimeout(300);
  await p.evaluate(()=>{S.N=21;renderAll()});   // 这边改了还没存
  await p2.evaluate(()=>{S.N=14;renderAll();projFlush()});await p.waitForTimeout(300);
  check('另一个标签页改过，这边暂停保存并提示',await p.isVisible('#projConflict'),await p.textContent('#projSave'));
  await p.click('#projTakeTheirs');await p.waitForTimeout(200);
  check('选“用那边的版本”后同步过来',await p.evaluate(()=>S.N===14&&document.querySelector('#projConflict').hidden));
  await p2.close();
  // 按单品：带入单品、霸王杯不带、满可售参考、改杯均价、星期开关、保存载入记录
  await p.click('.tab[data-tab=calc]');
  await p.evaluate(()=>{S.sel=new Set([DATA.find(x=>x.name==='龙井上新项目').id]);S.products=[];S.N=60;S.submitted=null;S.submissionReason='';S.adj=100;S.weights={};renderAll()});
  await p.click('#method [data-m=sku]');await p.waitForTimeout(200);
  check('切到按单品自动带入勾选对标的单品，霸王杯不带',await p.evaluate(()=>S.products.length===2&&!S.products.some(x=>/霸王杯/.test(x.ref))&&!document.querySelector('#prodCard').hidden),await p.evaluate(()=>JSON.stringify(S.products)));
  check('一页看懂：出结论句、四步拆解和分批条',await p.isVisible('#storyCard')&&/比参考单品实际/.test(await p.textContent('#storySub'))&&/满在售/.test(await p.textContent('#storySub'))&&await p.isVisible('#storyChart .sm-cov')&&await p.$$eval('#storySteps .st',x=>x.length)>=4&&await p.$$eval('#storyChart .sm-b',x=>x.length)===3);
  await p.click('#storyPlay');await p.waitForTimeout(500);
  check('一步步看：先停在第 1 步，里程碑先藏着',await p.evaluate(()=>STORY.playing&&STORY.active===0&&!!document.querySelector('#storyChart .sm-pill.hide')));
  await p.click('#storyPlay');await p.waitForTimeout(900);
  check('再点停下，回到全部展开',await p.evaluate(()=>!STORY.playing&&STORY.active===STORY.data.steps.length&&!document.querySelector('#storyChart .sm-pill.hide')));
  await p.click('#storySteps [data-step="1"] .st-b');await p.waitForTimeout(900);
  check('点第 2 步，图停在门店折算那一步',await p.evaluate(()=>STORY.stage===1&&document.querySelector('#storySteps [data-step="1"]').classList.contains('cur')));
  check('图上面那句话跟着换成第 2 步',/第 2 步/.test(await p.textContent('#storyCap')));
  await p.click('#storySteps [data-total] .st-b');await p.waitForTimeout(900);
  check('点黄色的目标那一行，回到全貌',await p.evaluate(()=>STORY.active===STORY.data.steps.length&&STORY.stage===STORY.data.stageCount-1&&!document.querySelector('#storyChart .sm-pill.hide')&&document.querySelector('#storySteps .st.total').classList.contains('on')));
  await p.click('#storySteps [data-step="0"] .st-b');await p.waitForTimeout(900);await p.click('#storySteps [data-step="0"] .st-b');await p.waitForTimeout(900);
  check('同一步再点一次也回到全貌',await p.evaluate(()=>STORY.active===STORY.data.steps.length));
  check('算式条：5 格，最后一格是 GMV 目标',await p.$$eval('#storyEq .eq-g',x=>x.length)===5&&/GMV 目标/.test(await p.textContent('#storyEq .eq-g.total'))&&/日店均/.test(await p.textContent('#storyNote')));
  const firstStep=p.locator('#storySteps [data-step="0"] button');
  await firstStep.focus();await p.keyboard.press('Enter');
  check('键盘切换步骤保留焦点与按下状态',await firstStep.getAttribute('aria-pressed')==='true'&&await firstStep.evaluate(b=>b===document.activeElement));
  await p.evaluate(()=>{S.method='curve';renderAll()});await p.waitForTimeout(850);
  check('播放中切换算法，上一张图的动画已清除',await p.evaluate(()=>STORY.data.kind==='curve'&&STORY.stage===STORY.data.stageCount-1&&STORY.anim===0));
  await p.evaluate(()=>{S.method='sku';renderAll()});
  for(const width of [320,1000,1360]){
    await p.setViewportSize({width,height:900});
    check(`算式在 ${width}px 宽度内完整显示`,await p.$$eval('#storyEq .eq-t',cards=>cards.every(card=>card.scrollWidth<=card.clientWidth+1)));
  }
  if(SHOT)await p.locator('#storyCard').screenshot({path:SHOT+'/story-desktop.png',animations:'disabled'});
  if(SHOT){
    await p.setViewportSize({width:390,height:844});
    await p.emulateMedia({colorScheme:'dark'});
    await p.locator('#storyCard').screenshot({path:SHOT+'/story-phone-dark.png',animations:'disabled'});
    await p.emulateMedia({colorScheme:'light'});
    await p.setViewportSize({width:1360,height:900});
  }
  check('目标区有按参考期动销的对比，天数表有 1 天',/按参考期实际动销只有/.test(await p.textContent('#hero'))&&await p.isVisible('#horizon th[data-n="1"]'));
  await p.fill('#prodList [data-f=price][data-i="1"]','25');await p.dispatchEvent('#prodList [data-f=price][data-i="1"]','change');
  check('改产品杯均价生效',await p.evaluate(()=>compute().items[1].price===25));
  await p.click('#pWeekday');const off=await p.evaluate(()=>S.weekdayAdj===false&&!/首发/.test(document.querySelector('#hero .hero-s').textContent));await p.click('#pWeekday');
  check('星期调整可以关',off);
  await p.click('#saveRecord');check('按单品能保存记录',/已保存/.test(await p.textContent('.toast')));
  await p.evaluate(()=>{S.products=[];S.method='curve';renderAll()});
  await p.click('.tab[data-tab=records]');await p.click('[data-act=load]');await p.waitForTimeout(300);
  check('载入记录恢复本次产品',await p.evaluate(()=>S.method==='sku'&&S.products.length===2&&S.products[1].price===25));
  await p.click('.tab[data-tab=calc]');await p.click('details.menu summary');
  const [mdDl]=await Promise.all([p.waitForEvent('download'),p.click('#exportDoc')]);const mdTxt=fs.readFileSync(await mdDl.path(),'utf8');
  check('导出目标文档：整体目标、门店口径、测算依据、三批订货都有',['# 一 整体销售目标','全期60天','门店变化及数据口径','# 二 目标测算与校准依据','全程在售','往后推','# 三 三批订货','大区确认及下单规则','（待填）'].every(s=>mdTxt.includes(s)),mdTxt.slice(0,300));
  await p.click('.tab[data-tab=materials]');await p.waitForTimeout(200);
  check('原料页 60 天自动分三批',await p.evaluate(()=>matLast.batches.length===3&&matLast.coverage===25));
  // 单品异常日
  await p.click('.tab[data-tab=lib]');await p.waitForTimeout(200);
  const pend=()=>p.evaluate(()=>parseInt(document.querySelector('#marksCount').textContent));
  const n0=await pend();await p.click('#marksBox .mk [data-mok]');await p.waitForTimeout(100);
  check('疑似异常日点「正常」后待确认少一个',(await pend())<=n0&&await p.evaluate(()=>Object.keys(store.marksOk).length===1),`${n0}→${await pend()}`);
  await p.click('#marksFilter [data-mf=all]');
  const key=await p.evaluate(()=>{const p=DATA.find(x=>x.name==='龙井上新项目');return skuKey(p,p.skuCups.find(s=>s.name==='泰橘龙井冰柠茶'))});
  await p.click(`#marksBox .mk[data-key="${key}"] [data-mdel="0"]`);
  check('删掉内置的断货标记会保存',await p.evaluate(k=>store.marks[k].length===2,key));
  await p.click(`#marksBox .mk[data-key="${key}"] [data-mreset]`);
  check('恢复默认',await p.evaluate(k=>!(k in store.marks),key));
  // 删除项目
  await p.click('#projEdit');await p.click('#projDelete');await p.click('#projDelete');await p.waitForTimeout(200);
  check('删除项目后回到首页',await p.isVisible('#home')&&await p.evaluate(()=>projReadStore().length===0));
  if(SHOT)await p.screenshot({path:SHOT+'/home-after-delete.png'});
  check('没有脚本错误',!errs.length,errs.join('\n'));
  await b.close();console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
})();
