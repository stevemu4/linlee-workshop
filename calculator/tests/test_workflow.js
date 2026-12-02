// 浏览器流程：建项目→推荐对标→改天数→提报→保存→编辑项目→原料示例→刷新恢复→备份→手机宽度。用法：node tests/test_workflow.js [截图目录]
const {chromium}=require('playwright'),path=require('path'),fs=require('fs');
const URL='file://'+path.join(__dirname,'..','dist','index.html');
const SHOT=process.argv[2];
let ok=true;const check=(n,c,d='')=>{console.log((c?'✓ ':'✗ ')+n+(c?'':'  '+d));if(!c)ok=false};
(async()=>{
  const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1360,height:900},acceptDownloads:true});const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/xlsx|cdnjs|ERR_/.test(m.text()))errs.push(m.text())});
  let acceptDialog=true;
  p.on('dialog',d=>acceptDialog?d.accept():d.dismiss());
  // cdnjs 不通时用本地的 xlsx（XLSX_LOCAL 指向 xlsx.full.min.js）
  if(process.env.XLSX_LOCAL)await p.route(/cdnjs\.cloudflare\.com\/.*xlsx/,r=>r.fulfill({path:process.env.XLSX_LOCAL,contentType:'application/javascript'}));
  await p.goto(URL);await p.waitForTimeout(300);
  check('首次打开是项目首页',await p.isVisible('#home')&&!(await p.isVisible('#strip')));
  // 不选级别不能建
  await p.fill('#cName','12月草莓联名');await p.click('#createForm button[type=submit]');
  check('没选级别会提示',/级别/.test(await p.textContent('#cErr')));
  await p.click('input[name=cLevel][value=S] + span');await p.click('input[name=cTag][value=IP联名] + span');
  await p.fill('#cLaunch','2026-12-10');await p.keyboard.press('Escape');
  await p.click('#createForm button[type=submit]');await p.waitForTimeout(500);
  check('建好后进入目标页，项目条显示名称和级别',await p.textContent('#stripName')==='12月草莓联名'&&await p.textContent('#stripLv')==='S');
  check('项目条显示上线日和周几',/12月10日 周四上线/.test(await p.textContent('#stripDate')));
  const sel=await p.$$eval('#blist input:checked',e=>e.length);
  check('按级别自动选了 3 个推荐对标',sel===3,sel);
  check('推荐里有同级别理由',/同级别/.test(await p.textContent('#recBox')));
  check('按单品时先让人带入产品',/先加本次产品/.test(await p.textContent('#hero')));
  await p.click('#periodPicker [data-n="90"]');
  check('还没选产品时也能设 90 天',await p.inputValue('#pN')==='90'&&/先加本次产品/.test(await p.textContent('#hero')));
  await p.click('#periodPicker [data-n="7"]');
  await p.click('#heroProd');await p.waitForTimeout(300);
  check('带入单品后出目标',await p.evaluate(()=>S.products.length>0)&&await p.isVisible('#hero .hero-v'));
  const hero7=await p.textContent('#hero .hero-v');
  await p.click('#horizon th[data-n="30"]');await p.waitForTimeout(200);
  check('点 30 天列切换天数',/30 天/.test(await p.textContent('#hero .hero-k'))&&await p.textContent('#hero .hero-v')!==hero7);
  check('杯数是整数',/^\d{1,3}(,\d{3})*$/.test((await p.textContent('#hero .facts dd b')).trim()),await p.textContent('#hero .facts dd b'));
  check('四个档位，100% 标为目标',await p.$$eval('#hero .ladder .step',e=>e.length)===4&&/目标/.test(await p.textContent('#hero .step.base')));
  await p.click('#horizon th[data-n="7"]');
  // 提报改值必须写理由
  check('提报框默认收起',await p.isHidden('#submitBox'));
  await p.click('#submitToggle');await p.fill('#pSubmitted','8000000');await p.waitForTimeout(100);
  await p.click('#saveRecord');await p.waitForTimeout(100);
  check('提报和模型不同、没写理由时不能保存',/理由/.test(await p.textContent('.toast')));
  await p.fill('#pSubmissionReason','取整');await p.click('#saveRecord');await p.waitForTimeout(100);
  check('写了理由能保存',/已保存/.test(await p.textContent('.toast')));
  check('提报值进入项目条下方结果',/800\.0/.test(await p.textContent('#hero .hero-v')));
  // 编辑项目：改名、改级别，id 不变
  const idBefore=await p.evaluate(()=>PROJ.activeId);
  await p.click('#projEdit');await p.fill('#eName','12月草莓联名（改）');await p.click('input[name=eLevel][value=A] + span');await p.click('#editForm button[type=submit]');await p.waitForTimeout(500);
  check('改名后还是同一个项目',await p.evaluate(()=>PROJ.activeId)===idBefore&&await p.evaluate(()=>projReadStore().length)===1);
  check('项目条跟着变',await p.textContent('#stripName')==='12月草莓联名（改）'&&await p.textContent('#stripLv')==='A');
  check('推荐按新级别重新给出',/A 级/.test(await p.textContent('#recBox')));
  if(SHOT)await p.screenshot({path:SHOT+'/calc-desktop.png',fullPage:true});
  // 原料
  await p.click('#toMaterials');await p.waitForTimeout(200);
  check('原料页目标杯数 = 800 万 ÷ 杯均价',await p.evaluate(()=>{const T=matTarget();return Math.abs(T.chosen.cups-8000000/T.price)<1e-6}));
  await p.click('summary:has-text("示例")');await p.click('#matExample');await p.waitForTimeout(300);
  check('魔兽示例按单品杯量分配，4 种原料都算出来',await p.evaluate(()=>matLast.rows.length===4&&matLast.rows.every(x=>x.demand>0)&&matLast.mixOK));
  check('出杯核对表显示一套全家桶杯数',/一套全家桶/.test(await p.textContent('#stockBox'))&&await p.evaluate(()=>matLast.kitMin.s.name==='抹茶粉'));
  await p.click('#matTier [data-tier="1"]');await p.waitForTimeout(100);
  check('切 110% 档，杯数跟着变',await p.evaluate(()=>Math.abs(matLast.cups-matTarget().tiers[1].cups)<1e-6&&M.tier===1));
  await p.fill('#planDecision','2026-12-12');await p.keyboard.press('Escape');await p.dispatchEvent('#planDecision','change');await p.waitForTimeout(100);
  check('改决策日',await p.evaluate(()=>matLast.decision)==='2026-12-12');
  if(SHOT)await p.screenshot({path:SHOT+'/mat-desktop.png',fullPage:true});
  await p.waitForTimeout(600);
  // 导入真实表格（供应链表 + 研发表在同一个 sheet）到一个新项目
  if(process.env.XLSX_LOCAL){
    await p.click('#projHomeBtn');await p.fill('#cName','魔兽抹茶验算');await p.click('input[name=cLevel][value=A] + span');await p.fill('#cLaunch','2026-10-16');await p.keyboard.press('Escape');await p.click('#createForm button[type=submit]');await p.waitForTimeout(400);
    await p.click('#toMaterials');await p.setInputFiles('#matFile',{name:'魔兽抹茶_供应链与配方.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:fs.readFileSync(path.join(__dirname,'魔兽抹茶_供应链与配方.xlsx'))});await p.waitForTimeout(800);
    check('Excel 一次导入配方和规格',await p.evaluate(()=>M.recipe.length===10&&M.specs.length===4),await p.textContent('#matStatus'));
    check('导入提示里有“补货周期 200箱”',/200箱/.test(await p.textContent('#matNotice')));
    await p.click('#matSubtabs [data-sub=mix]');await p.click('#matMixMode [data-mix=equal]');await p.waitForTimeout(200);
    check('导入后 4 种原料都能算',await p.evaluate(()=>matLast.rows.length===4&&matLast.rows.every(x=>!x.notes.length)),await p.evaluate(()=>JSON.stringify(matLast.rows.map(x=>x.notes))));
    if(SHOT)await p.screenshot({path:SHOT+'/mat-import.png',fullPage:true});
    await p.click('#projHomeBtn');await p.click('.popen:has-text("草莓")');await p.waitForTimeout(300);await p.click('.tab[data-tab=materials]');
  }
  // 刷新恢复
  await p.reload();await p.waitForTimeout(400);
  check('刷新后自动打开上次的项目',await p.textContent('#stripName')==='12月草莓联名（改）');
  check('配方、档位、决策日都还在',await p.evaluate(()=>M.recipe.length===10&&M.tier===1&&M.plan.decision==='2026-12-12'));
  check('提报和理由还在',await p.evaluate(()=>S.submitted===8000000&&S.submissionReason==='取整'));
  // 第二个项目，互不影响
  await p.click('#projHomeBtn');await p.fill('#cName','春季纯产品');await p.click('input[name=cLevel][value=B] + span');await p.click('#createForm button[type=submit]');await p.waitForTimeout(400);
  check('新项目没有带入上一个项目的配方',await p.evaluate(n=>M.recipe.length===0&&projReadStore().length===n,process.env.XLSX_LOCAL?3:2));
  await p.click('#projHomeBtn');await p.click('.popen:has-text("草莓")');await p.waitForTimeout(300);
  check('切回去配方还在',await p.evaluate(()=>M.recipe.length===10));
  // 记录与备份
  await p.click('.tab[data-tab=records]');
  check('记录页有 1 条',await p.$$eval('#recordsTbl tbody tr',r=>r.length)===1);
  const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#backupRecords')]);
  const file=await dl.path(),json=JSON.parse(fs.readFileSync(file,'utf8'));
  check('备份含所有项目和 1 条记录',json.projects.length===(process.env.XLSX_LOCAL?3:2)&&json.records.length===1);
  check('备份能通过校验',await p.evaluate(j=>{try{validateBackup(j);return true}catch(e){return e.message}},json)===true);
  // 手机宽度不出现横向滚动
  await p.setViewportSize({width:390,height:844});await p.click('.tab[data-tab=calc]');await p.waitForTimeout(300);
  check('手机宽度目标页无横向滚动',await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),await p.evaluate(()=>document.documentElement.scrollWidth));
  if(SHOT)await p.screenshot({path:SHOT+'/calc-phone.png',fullPage:true});
  await p.click('.tab[data-tab=materials]');await p.waitForTimeout(300);
  check('手机宽度原料页无横向滚动',await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),await p.evaluate(()=>document.documentElement.scrollWidth));
  if(SHOT)await p.screenshot({path:SHOT+'/mat-phone.png',fullPage:true});
  check('图片识别结果解析：数字清洗、缺应产率补 100 并提示',await p.evaluate(()=>{const d=ocrParse(JSON.stringify({recipe:[{drink:'A',name:'糖',amount:'1,5',unit:'克'}],specs:[{name:'糖',pack:'1kg/袋',incoming:'10',yield:''}],warnings:[]}),'both');return d.recipe[0].unit==='g'&&d.specs[0].yield==='100'&&d.warnings.some(w=>/应产率/.test(w))}));
  await p.click('#matDays [data-days="90"]');
  check('原料页可独立选 90 天，目标页仍是 7 天',await p.evaluate(()=>S.N===7&&matLast.T.N===90&&matLast.batches.at(-1).cups>0)&&/90 天模型/.test(await p.textContent('#matBig')));
  await p.click('#matDays [data-days="follow"]');
  check('原料页切回跟随，恢复 7 天提报档位',await p.evaluate(()=>matLast.T.N===7&&Math.abs(matLast.T.chosen.gmv-8800000)<.01));
  await p.click('.tab[data-tab=calc]');
  acceptDialog=false;
  await p.click('#periodPicker [data-n="90"]');
  check('取消切换保留原天数、提报和理由',await p.evaluate(()=>S.N===7&&S.submitted===8000000&&S.submissionReason==='取整'));
  acceptDialog=true;
  const preview90=await p.textContent('#horizon tbody tr:first-child [data-n="90"]');
  await p.click('#periodPicker [data-n="90"]');
  check('确认切换后使用预览的 90 天模型，旧提报和理由清空',await p.evaluate(()=>S.N===90&&S.submitted===null&&!S.submissionReason)&&await p.textContent('#hero .hero-v')===preview90+'万');
  await p.waitForTimeout(500);await p.reload();
  check('刷新后仍是 90 天，已保存的 7 天测算可用',await p.evaluate(()=>S.N===90&&store.records.some(r=>r.params.N===7&&r.target===8000000)));
  for(const t of ['lib','hist','data']){await p.click(`.tab[data-tab=${t}]`);await p.waitForTimeout(150)}
  check('没有脚本错误',!errs.length,errs.join('\n'));
  await b.close();
  console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
})();
