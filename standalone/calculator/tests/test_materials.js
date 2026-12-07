// 原料计算：橙子罐头、共用原料、单位换算、全家桶、补货日期、冷热占比。用法：node tests/test_materials.js
const vm=require('vm'),{load}=require('./test_model.js');
const c=load();let ok=true;
const check=(name,cond,detail='')=>{console.log((cond?'✓ ':'✗ ')+name+(cond?'':'  '+detail));if(!cond)ok=false};
const run=s=>vm.runInContext(s,c);
// 1. 橙子：40 万杯 × 30g ÷ 60% = 20,000 kg；850g/罐 → 23,530 罐；12 罐/箱 → 1,961 箱
const orange=run('matOrangeData()');
const T={chosen:{label:'100%',cups:400000},stores:1969,launch:'2026-12-10',N:14}; // 14 天只分一批：首批覆盖 14 天
const mix={products:['橙子冰柠茶｜冷','橙子冰柠茶｜热'],shares:{'橙子冰柠茶｜冷':.5,'橙子冰柠茶｜热':.5},errors:[]};
c.__args=[T,mix,orange.specs,orange.recipe,{coverage:'14',decision:'',lastMile:'5'},'2026-11-05'];
let r=run('matReport(...__args)'),x=r.rows[0];
check('橙子需求 20,000 kg',Math.abs(x.demand-2e7)<1e-6,x.demand);
check('23,530 罐 / 1,961 来货箱',x.neededPacks===23530&&x.neededIncoming===1961,`${x.neededPacks}/${x.neededIncoming}`);
check('销售箱 5,883（4 罐/箱）',x.neededSales===5883,x.neededSales);
check('补货：决策日默认第 5 天 12/14',r.decision==='2026-12-14',r.decision);
check('首批 14 天用完 12/23',r.end==='2026-12-23',r.end);
check('到店 = 12/14 + 15 + 7 + 5 = 2027-01-10',x.arrival==='2027-01-10',x.arrival);
check('缺口 17 天',x.gap===17,x.gap);
check('最晚下单 = 12/24 − 27 天 = 11/27',x.latest==='2026-11-27',x.latest);
check('11/5 时还没过最晚下单日',x.late===false);
// 2. 全家桶与能撑杯数
orange.specs[0].stockSales='6000';orange.specs[0].kitBoxes='1';
r=run('matReport(...__args)');x=r.rows[0];
check('全家桶预留 = 1969 × 1',x.reserved===1969&&x.single===6000-1969,`${x.reserved}/${x.single}`);
check('建议首批 = max(5883, 1969)',x.recommend===5883&&x.reason==='按销售');
check('能撑 = 6000×4×850g×0.6/30g = 408,000 杯',Math.abs(x.capacity-408000)<1e-6&&Math.abs(r.bottleneck-408000)<1e-6,x.capacity);
check('起订量 200 箱 × 12 ÷ 4 = 600 销售箱，首批的 10%',x.moqSales===600&&Math.abs(x.moqRatio-.1)<1e-9);
// 3. 共用原料 + g/ml 换算要密度 + 冷热占比
const recipe=[{drink:'A',temp:'冷',name:'牛奶',spu:'M',amount:'100',unit:'ml',note:''},{drink:'B',temp:'热',name:'牛奶',spu:'M',amount:'50',unit:'g',note:''}];
const spec=[{name:'牛奶',spu:'M',storage:'',pack:'1L/盒',incoming:'12',selling:'12',yield:'100',loss:'0',production:'',delivery:'',moq:'',replenDays:'',replenMoq:'',shelf:'',density:'',stockSales:'',kitBoxes:'',note:''}];
const mix2={products:['A｜冷','B｜热'],shares:{'A｜冷':.8,'B｜热':.2},errors:[]};
c.__args=[{chosen:{label:'100%',cups:1000},stores:10,launch:'',N:7},mix2,spec,recipe,{},'2026-11-05'];
r=run('matReport(...__args)');
check('g/ml 混用缺密度时不出数',r.rows[0].demand===null&&r.rows[0].notes.some(n=>/密度/.test(n)),JSON.stringify(r.rows[0].notes));
spec[0].density='1.03';r=run('matReport(...__args)');
check('补密度后：800×100ml + 200×50g÷1.03',Math.abs(r.rows[0].demand-(80000+200*50/1.03))<1e-6,r.rows[0].demand);
spec[0].loss='5';r=run('matReport(...__args)');
check('损耗 5% 按需求加成',Math.abs(r.rows[0].demand-(80000+200*50/1.03)*1.05)<1e-6);
// 4. 冷热占比按对标热饮杯量
c.__p=[{name:'X',weight:1,skus:[{name:'热奶',temp:'热',dailyCups:[30,30]},{name:'冰茶',temp:'冷',dailyCups:[70,70]}]}];
const ts=run("matTempShares(['A｜冷','B｜热'],__p,7)");
check('热饮占比 30%',Math.abs(ts.shares['B｜热']-.3)<1e-12&&Math.abs(ts.shares['A｜冷']-.7)<1e-12,JSON.stringify(ts));
// 5. 导入：表头识别与校验
const rows=[['饮品名称','原料名称','SPU ID','单杯用量','单位','冷热','备注'],['橙子','罐头','S1','30','克','冷','']];
check('配方导入把“克”转成 g',run(`matImportRows(${JSON.stringify(rows)},'recipe')`)[0].unit==='g');
let threw=false;try{run(`matImportRows([['原料名称','最小规格'],['a','1g']],'spec')`)}catch(e){threw=/来货箱规/.test(e.message)}
check('规格缺来货箱规列时报错',threw);
check('CSV 引号',JSON.stringify(run(`matReadCSV('a,"b,c"\\n1,"x""y"')`))==='[["a","b,c"],["1","x\\"y"]]');
// 6. 旧版项目数据（v1.6.1）清洗
const old=run(`matSanitize({recipe:[{drink:'a',name:'b',amount:'1',unit:'g'}],specs:[],detail:2,mode:'reverse',inventory:{x:{qty:'1',unit:'box'}},plan:{coverage:'8'}})`);
check('旧 detail 档位迁移到 tier，旧覆盖天数变成分批切点，多余字段丢掉',old.tier===2&&old.plan.cuts==='8'&&!('inventory' in old)&&!('mode' in old));
// 7. 真实表：供应链确定版 + 研发配方表在同一个 sheet（魔兽抹茶项目，2026-10）
const E='';
const sheet=[['单位：ml'],[E,'供应链建议-确定版'],['门店等级','物料名称','储存温度','最小规格','来货箱规\n箱/n*最小规格','销售箱规\n箱/n*最小规格','组成箱数\nn*销售箱规','应产率','小包装单份应产量','单杯用量','单份可出杯数','整箱可出杯数','套装可出杯数'],
 ['统一','抹茶粉','常温','100','1','2','1','100%','100','3','33.3','67','67'],['统一','味全纯牛乳','常温','250','12','12','1','100%','250','51','4.9','59','59'],['统一','雀巢淡奶油','常温','1000','12','2','1','100%','1000','22','45.5','91','91'],['统一','柚子汁','冷冻','1000','12','1','1','100%','1000','20','50.0','50','50'],
 [],[E,E,'研发需提供信息'],[E,'涉及新物料','饮品名称','SPUID','所需包材或原料','所需用量','配方单位','应产率','备注','生产周期','备仓送货周期','起送量','起订量','补货起订量','补货周期','产品规格'],
 ['1','雀巢淡奶油','抹茶椰青水（500ml，名称暂定）','SPU0090','抹茶粉','3.75','g'],[E,E,E,'SPU0303','味全纯牛乳','18.75','ml',E,E,'10天','5天','200箱','200箱','200箱','200箱','250ml*12瓶'],[E,E,E,E,'雀巢淡奶油','25','g',E,'1瓶1L装奶油可做40杯抹茶椰青水','20','5','100','100','100','15','1L*12瓶/箱'],
 ['2',E,'香柚抹茶奶（500ml，名称暂定）','SPU0090','抹茶粉','3.75','g'],[E,E,E,'SPU0303','味全纯牛乳','58.75','ml',E,E,'10天','5天','200箱','200箱','200箱','200箱','250ml*12瓶'],[E,E,E,E,'雀巢淡奶油','25','g',E,E,'20','5','100','100','100','15','1L*12瓶/箱'],[E,E,E,'SPU0240','冷冻柚子汁','20','ml'],
 ['3',E,'热香柚抹茶奶（500ml，名称暂定）','SPU0090','抹茶粉','3','g'],[E,E,E,'SPU0303','味全纯牛乳','75','ml',E,E,'10天','5天','200箱','200箱','200箱','200箱','250ml*12瓶'],[E,E,E,E,'雀巢淡奶油','20','g',E,E,'20','5','100','100','100','15','1L*12瓶/箱']];
c.__sheet=sheet;
const sp=run("matImportRows(__sheet,'spec')"),rc=run("matImportRows(__sheet,'recipe')");
check('同一个 sheet 认出 4 种规格、10 行配方',sp.length===4&&rc.length===10,`${sp.length}/${rc.length}`);
check('组成箱数、应产率 100% 读对',sp.every(x=>x.kitBoxes==='1'&&x.yield==='100')&&sp[0].selling==='2');
check('合并单元格的饮品名向下补齐',rc[1].drink==='抹茶椰青水（500ml，名称暂定）'&&rc[9].drink.startsWith('热香柚'));
check('按名称判断冷热',rc[0].temp==='冷'&&rc[9].temp==='热');
check('补货周期填成“200箱”会提示并留空',rc.warnings.some(w=>/补货周期.*200箱/.test(w)),JSON.stringify(rc.warnings));
c.__sp=sp;c.__rc=rc;const merged=run('matMergeSupply(__sp,__rc.supply)');
const milk=sp.find(x=>x.name==='味全纯牛乳'),cream=sp.find(x=>x.name==='雀巢淡奶油');
check('研发表右侧的周期合并进规格表',milk.production==='10'&&milk.delivery==='5'&&milk.minShip==='200'&&milk.replenDays===''&&cream.replenDays==='15'&&cream.production==='20',JSON.stringify([milk,cream]));
// 按魔兽实际 7 天单品杯量的结构算
const mix3={products:['抹茶椰青水（500ml，名称暂定）｜冷','香柚抹茶奶（500ml，名称暂定）｜冷','热香柚抹茶奶（500ml，名称暂定）｜热'],errors:[]};
const v=[36295,36356,12803],tot=v.reduce((a,b)=>a+b);mix3.shares=Object.fromEntries(mix3.products.map((p,i)=>[p,v[i]/tot]));
c.__args=[{chosen:{label:'100%',cups:tot},stores:1980,launch:'2026-10-16',N:7},mix3,sp,rc,{},'2026-11-05'];
r=run('matReport(...__args)');const R=n=>r.rows.find(x=>x.s.name===n);
check('只写数字的最小规格按配方单位算（奶油 1000 → 1000g，不用密度）',R('雀巢淡奶油').pack.unit==='g'&&!R('雀巢淡奶油').notes.length,JSON.stringify(R('雀巢淡奶油').notes));
check('“冷冻柚子汁”对上规格表的“柚子汁”',R('柚子汁').details.length===1&&r.rows.length===4&&R('柚子汁').hints.some(h=>/冷冻柚子汁/.test(h)));
check('柚子汁 一份 50 杯、一套 50 杯（和供应链表一致）',Math.abs(R('柚子汁').cupsPerPack-50)<1e-9&&Math.abs(R('柚子汁').cupsPerKit-50)<1e-9);
const mt=R('抹茶粉');
check('抹茶粉按实际结构平均每杯 3.64g，一套全家桶约 55 杯（表里按 3g 算成 67）',Math.abs(mt.netUsing-3.638)<.01&&Math.abs(mt.cupsPerKit-55)<.5,`${mt.netUsing} ${mt.cupsPerKit}`);
check('全家桶在单店能卖：抹茶粉最先用完，约 8.9 天',r.kitMin.s.name==='抹茶粉'&&Math.abs(r.kitMin.kitDays-8.9)<.1,r.kitMin&&r.kitMin.kitDays);
check('首批最晚下单 = 10/16 − (20+5+5) = 9/16（淡奶油）',r.firstLatest==='2026-09-16'&&r.firstNames[0]==='雀巢淡奶油',r.firstLatest);
console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
