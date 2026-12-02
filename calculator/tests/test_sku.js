// 按单品 + 星期调整 + 分批：用 2027 龙井目标文档验算。用法：node tests/test_sku.js
// 老口径（按参考期实际动销，fullSell:false）复现文档：1,900 家；原味 = 龙井手打柠檬茶；果味 = 泰橘龙井冰柠茶（第 30 天下架，按原味延售）；霸王杯不算。
const vm=require('vm'),{load}=require('./test_model.js');
const c=load();let ok=true;
const check=(name,cond,detail='')=>{console.log((cond?'✓ ':'✗ ')+name+(cond?'':'  '+detail));if(!cond)ok=false};
const run=s=>vm.runInContext(s,c);
c.store.marks={};c.store.marksOk={};
Object.assign(c.S,{method:'sku',N:60,stores:1900,rate:100,launch:'',weekdayAdj:true,fullSell:false,products:[]});
run(`{const p=DATA.find(p=>p.name==='龙井上新项目'),y=p.skuCups.find(s=>s.name==='龙井手打柠檬茶'),t=p.skuCups.find(s=>s.name==='泰橘龙井冰柠茶');
  S.products=[{name:'原味',ref:skuKey(p,y),price:null,anchor:''},{name:'果味',ref:skuKey(p,t),price:null,anchor:skuKey(p,y)}]}`);
check('果味默认按自己的曲线往后推（延售参照留空）',run(`{const p=DATA.find(p=>p.name==='龙井上新项目');skuDefaultAnchor(p,p.skuCups.find(s=>s.name==='泰橘龙井冰柠茶'))}`)==='');
let R=run('compute()');const [y,f]=R.items;
check('文档口径：果味延售参照选原味',f.anc&&f.anc.s.name==='龙井手打柠檬茶');
check('原味 60 天 ≈ 49.17 万杯（按当天全国门店折算）',Math.abs(y.cumA[59]-491734)<50,y.cumA[59]);
check('果味延售比例 = 第 22–29 天 1.013',Math.abs(f.ratioA-1.0133)<.0005,f.ratioA);
check('果味实际可售 ≈ 42.26 万杯（文档 42.3）',Math.abs(f.cumA[59]-422644)<50,f.cumA[59]);
check('满在售作参考：比老口径高',f.cumF[59]>f.cumA[59]*1.2,`${f.cumF[59]}`);
check('老口径合计 ≈ 91.4 万杯，和文档一致',Math.abs(R.modelCups-914378)<100&&Math.abs(R.modelTarget/R.price-R.modelCups)<1,`${R.modelCups} ${R.fullCups}`);
check('疑似异常日提示去对标库确认',run('calculationWarnings(compute())').some(w=>/疑似异常/.test(w)));
// 星期：2026-04-16 周四首发 → 2027-03-19 周五首发
const before=[1,3,7].map(n=>run(`targetAt(compute(),${n})`));
c.S.launch='2027-03-19';R=run('compute()');
const after=[1,3,7].map(n=>run(`targetAt(compute(),${n})`));
check('挪到周五后 60 天总量不变',Math.abs(R.modelCups-914378)<100,R.modelCups);
check('周五首发：首日更高（周五 > 周四），首周也更高',after[0]>before[0]*1.1&&after[2]>before[2],`${before} → ${after}`);
check('关掉星期调整就回到原值',(()=>{c.S.weekdayAdj=false;const v=run('targetAt(compute(),1)');c.S.weekdayAdj=true;return Math.abs(v-before[0])<1})());
// 曲线法是平滑曲线，不按星期挪
Object.assign(c.S,{method:'curve',sel:new Set([run(`DATA.find(p=>p.name==='龙井上新项目').id`)])});
c.S.N=7;const C7=run('compute().modelTarget');c.S.launch='';const C7raw=run('compute().modelTarget');c.S.N=60;
check('曲线法：填不填上线日结果一样',Math.abs(C7-C7raw)<1e-6,`${C7}/${C7raw}`);
// 旧算法名一律当按单品
check('老的 actual / cups 当按单品',run(`normMethod('actual')`)==='sku'&&run(`normMethod('cups')`)==='sku'&&run(`normMethod('curve')`)==='curve');
// 用户改异常日：删掉泰橘的标记后满可售 = 实际可售前 29 天
Object.assign(c.S,{method:'sku',launch:''});
run(`store.marks[S.products[1].ref]=[]`);R=run('compute()');
check('删掉异常日后，满在售不再补断货（只剩在售门店补回）',R.items[1].fix.every(v=>Math.abs(v)<1e-9)&&R.items[1].sale.every(v=>v===0)&&(()=>{c.S.fullSell=true;const r=run('compute()').items[1];c.S.fullSell=false;return r.fix.every(v=>Math.abs(v)<1e-9)&&r.sale.slice(0,29).reduce((a,b)=>a+b,0)>0})());
run(`store.marks={}`);
check('标「正常」后不再提示',(()=>{run(`{const it=compute().items[0];store.marksOk[skuKey(it.p,it.s)]=it.s.suspects.map(x=>x.day)}`);return !run('calculationWarnings(compute())').some(w=>/龙井手打柠檬茶 有/.test(w))})());
// 分批：60 天自动 25 / 45 切，按周五首发
c.S.launch='2027-03-19';
run('globalThis.M=matBlank()');const T=run('matTarget()');
check('原料目标曲线第 60 天 = 目标杯数',Math.abs(T.curve(60)-T.chosen.cups)<1);
const mix={products:['a｜冷'],shares:{'a｜冷':1},errors:[]};c.__a=[T,mix,[],[],{},'2026-11-09'];
let r=run('matReport(...__a)');
const per=r.batches.map(b=>Math.round(b.perStore));
check('三批：D1–25 / D26–45 / D46–60',r.batches.map(b=>b.from+'-'+b.to).join(' ')==='1-25 26-45 46-60');
check('每批杯数 ≈ 57.3 / 19.6 / 14.5 万，每店 302 / 103 / 77 杯（文档 301/103/77）',Math.abs(r.batches[0].cups-572989)<300&&Math.abs(per[1]-103)<=1&&Math.abs(per[2]-77)<=1&&Math.abs(per[0]-302)<=1,JSON.stringify(per));
check('首批管到第 25 天',r.coverage===25&&r.end==='2027-04-12',r.end);
c.__a[4]={cuts:'20，40'};r=run('matReport(...__a)');
check('手填切点（中文逗号也行）',r.batches.map(b=>b.to).join(',')==='20,40,60'&&!r.batchAuto);
c.__a[4]={cuts:'abc'};r=run('matReport(...__a)');
check('切点写错提示并按自动分',r.errors.some(e=>/分批/.test(e))&&r.batches.length===3);
check('14 天只一批、21 天分两批',run('matBatchEnds("",14).ends.join()')==='14'&&run('matBatchEnds("",21).ends.join()')==='14,21');
check('45 天整只切两批，末尾没有 0 天批次',run('matBatchEnds("",45).ends.join()')==='25,45');
// 合并单品：冷热算一款 = 各自折算后相加
Object.assign(c.S,{method:'sku',launch:'2027-02-26',N:60,stores:1800,rate:100});
run(`{const p=DATA.find(p=>p.name==='阿芙&芭乐上新'),k=n=>skuKey(p,p.skuCups.find(s=>s.name===n));S.products=[{name:'冷',ref:k('粉芭乐葡萄奶'),price:null,anchor:''},{name:'热',ref:k('热粉芭乐葡萄奶'),price:null,anchor:skuDefaultAnchor(p,p.skuCups.find(s=>s.name==='热粉芭乐葡萄奶'))}]}`);
const sep=run('compute()');const two=sep.items[0].cumA[59]+sep.items[1].cumA[59];
check('热饮默认延售参照同名冷饮',run(`S.products[1].anchor`).endsWith('::粉芭乐葡萄奶'));
run(`S.products=[{...S.products[0],name:'芭乐果茶',extra:[S.products[1].ref]}]`);
const mer=run('compute()');
check('合并成一个产品 = 冷热分别算再相加',mer.items.length===1&&Math.abs(mer.items[0].cumA[59]-two)<1&&mer.items[0].parts.length===2,`${mer.items[0].cumA[59]} vs ${two}`);
// 满在售（27 年口径，默认）：1800 家一直在卖、不断货，果味按自己的曲线卖满 60 天
Object.assign(c.S,{fullSell:true,stores:1800,launch:'',N:60});
run(`{const p=DATA.find(p=>p.name==='龙井上新项目');S.products=['龙井手打柠檬茶','泰橘龙井冰柠茶'].map(n=>{const s=p.skuCups.find(x=>x.name===n);return {name:n,ref:skuKey(p,s),price:null,anchor:skuDefaultAnchor(p,s)}})}`);
R=run('compute()');const [y2,f2]=R.items;
check('满在售：原味 = 每天 销量 ÷ 当天在卖门店 × 1800，≈ 54.66 万杯',Math.abs(y2.cumA[59]-546601)<50,y2.cumA[59]);
check('满在售：果味断货、清货日按原味 × 1.142 补',Math.abs(f2.ratioF-1.142)<.001,f2.ratioF);
check('满在售：果味下架后按自己的曲线推，60 天 ≈ 30 天的 1.6 倍',f2.fitFrom===30&&f2.cumA[59]/f2.cumA[29]>1.5&&f2.cumA[59]/f2.cumA[29]<1.7,f2.cumA[59]/f2.cumA[29]);
check('满在售合计比老口径高 2–4 成，老口径作参考',R.modelCups/R.fullCups>1.2&&R.modelCups/R.fullCups<1.4,R.modelCups/R.fullCups);
check('满在售：拆解 = 门店规模 + 在售补回 + 断货补回 + 下架补卖',(()=>{const s=k=>R.items.reduce((a,it)=>a+it[k].slice(0,60).reduce((x,v)=>x+v,0),0);return Math.abs(s('scl')+s('sale')+s('fix')+s('ext')-R.modelCups)<1&&s('sale')>0&&s('fix')>0})());
check('满在售提醒：补回门店按平均单店算',run('calculationWarnings(compute())').some(w=>/在售门店/.test(w)&&/卖得差/.test(w)));
run(`{const y=DATA.find(x=>x.name==='阿芙&芭乐上新'),k=n=>skuKey(y,y.skuCups.find(s=>s.name===n));S.products=[{name:'芭乐柠茶',ref:k('粉芭乐冰柠茶'),price:null,anchor:''},{name:'芭乐果茶',ref:k('粉芭乐葡萄奶'),price:null,anchor:'',extra:[k('热粉芭乐葡萄奶')]}]}`);
const bw=run('calculationWarnings(compute())');
check('芭乐：热粉芭乐葡萄奶补回太多，单独点名并提热饮',bw.some(w=>/^热粉芭乐葡萄奶 在售门店补回/.test(w)&&/热饮/.test(w))&&!bw.some(w=>/^粉芭乐冰柠茶 在售门店补回/.test(w)),bw.join(' | '));
// 泰绿 90 天考核：目标页仍在 7 天，另有手填提报；对照列与原料页按自己的周期算。
Object.assign(c.S,{launch:'2027-04-08',N:7,submitted:8000000});
run(`{const p=DATA.find(x=>x.name.includes('泰绿手打柠檬茶系列（2025季）'));
  const refs=p.skuCups.filter(s=>s.cup!=='霸王杯').map(s=>skuKey(p,s));
  S.products=[{name:'泰绿常规杯',ref:refs[0],extra:refs.slice(1),price:null,anchor:''}]}`);
const model90=run('compute(90,null)'),preview90=run('horizonRows(compute()).find(row=>row.N===90)');
check('泰绿 90 天仍约 212 万杯、4116 万 GMV',Math.abs(model90.modelCups-2120000)<1000&&Math.abs(model90.modelTarget-41160000)<30000,`${model90.modelCups} / ${model90.modelTarget}`);
check('90 天预览与独立模型值相同，7 天仍用手填提报',Math.abs(preview90.gmv-model90.modelTarget)<.01&&Math.abs(preview90.cups-model90.modelCups)<.01&&run('horizonRows(compute()).find(row=>row.N===7).gmv')===8000000);
const stock90=run('M.N=90;matTarget()');
check('原料页独立选 90 天，D61–90 有销量并计入原料',stock90.chosen.gmv===model90.modelTarget&&Math.abs(stock90.curve(90)-model90.modelCups)<.01&&stock90.curve(90)>stock90.curve(60));
c.__a=[stock90,mix,[],[],{},'2026-11-09'];
const batches90=run('matReport(...__a)').batches;
check('90 天切四批，分批杯数合计等于目标',batches90.map(b=>b.to).join() === '25,45,65,90'&&Math.abs(batches90.reduce((sum,b)=>sum+b.cups,0)-stock90.chosen.cups)<.01);
check('切回跟随，还是 7 天的手填提报',run('M.N=null;matTarget().chosen.gmv')===8000000&&c.S.N===7);
c.S.launch='2027-04-09';
const withWeekday=run('compute(90,null)'),d60=run('compute(60,null)');
c.S.weekdayAdj=false;
const withoutWeekday=run('compute(90,null)');
check('换首发星期保住前 60 天和 D61–90 两段总量',
  ['cumA','cumF'].every(key=>[59,89].every(i=>Math.abs(withWeekday.items[0][key][i]-withoutWeekday.items[0][key][i])<.01))
    &&Math.abs(withWeekday.items[0].actual[60]-withoutWeekday.items[0].actual[60])>1);
check('泰绿 60 天与 90 天计划的前 60 天逐日杯数一致',
  d60.items[0].actual.slice(0,60).every((cups,i)=>Math.abs(cups-withWeekday.items[0].actual[i])<.01));
console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
