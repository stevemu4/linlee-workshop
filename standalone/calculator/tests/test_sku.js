// 按单品 + 星期调整 + 分批：用 2027 龙井目标文档验算。用法：node tests/test_sku.js
// 文档口径：1,900 家；原味 = 龙井手打柠檬茶；果味 = 泰橘龙井冰柠茶（第 30 天下架，按原味延售）；霸王杯不算。
const vm=require('vm'),{load}=require('./test_model.js');
const c=load();let ok=true;
const check=(name,cond,detail='')=>{console.log((cond?'✓ ':'✗ ')+name+(cond?'':'  '+detail));if(!cond)ok=false};
const run=s=>vm.runInContext(s,c);
c.store.marks={};c.store.marksOk={};
Object.assign(c.S,{method:'sku',N:60,stores:1900,rate:100,launch:'',weekdayAdj:true,products:[]});
run(`{const p=DATA.find(p=>p.name==='龙井上新项目'),y=p.skuCups.find(s=>s.name==='龙井手打柠檬茶'),t=p.skuCups.find(s=>s.name==='泰橘龙井冰柠茶');
  S.products=[{name:'原味',ref:skuKey(p,y),price:null,anchor:''},{name:'果味',ref:skuKey(p,t),price:null,anchor:skuDefaultAnchor(p,t)}]}`);
let R=run('compute()');const [y,f]=R.items;
check('果味默认延售参照 = 龙井手打柠檬茶',f.anc&&f.anc.s.name==='龙井手打柠檬茶');
check('原味 60 天 ≈ 49.17 万杯（按当天全国门店折算）',Math.abs(y.cumA[59]-491734)<50,y.cumA[59]);
check('果味延售比例 = 第 22–29 天 1.013',Math.abs(f.ratioA-1.0133)<.0005,f.ratioA);
check('果味实际可售 ≈ 42.26 万杯（文档 42.3）',Math.abs(f.cumA[59]-422644)<50,f.cumA[59]);
check('果味满可售：第 5–13 天比例 1.149，≈ 51.75 万杯',Math.abs(f.ratioF-1.149)<.0005&&Math.abs(f.cumF[59]-517478)<50,`${f.ratioF} ${f.cumF[59]}`);
check('目标按实际可售 ≈ 91.4 万杯，满可售 ≈ 100.9 万只作参考',Math.abs(R.modelCups-914378)<100&&R.fullCups>R.modelCups*1.09&&Math.abs(R.modelTarget/R.price-R.modelCups)<1,`${R.modelCups} ${R.fullCups}`);
check('疑似异常日提示去对标库确认',run('calculationWarnings(compute())').some(w=>/疑似异常/.test(w)));
// 星期：2026-04-16 周四首发 → 2027-03-19 周五首发
const before=[1,3,7].map(n=>run(`targetAt(compute(),${n})`));
c.S.launch='2027-03-19';R=run('compute()');
const after=[1,3,7].map(n=>run(`targetAt(compute(),${n})`));
check('挪到周五后 60 天总量不变',Math.abs(R.modelCups-914378)<100,R.modelCups);
check('周五首发：首日更高（周五 > 周四），首周也更高',after[0]>before[0]*1.1&&after[2]>before[2],`${before} → ${after}`);
check('关掉星期调整就回到原值',(()=>{c.S.weekdayAdj=false;const v=run('targetAt(compute(),1)');c.S.weekdayAdj=true;return Math.abs(v-before[0])<1})());
// 项目口径的星期调整也只改分布：60 天不变、7 天变
Object.assign(c.S,{method:'actual',sel:new Set([run(`DATA.find(p=>p.name==='龙井上新项目').id`)])});
const A60=run('compute().modelTarget');c.S.N=7;const A7=run('compute().modelTarget');c.S.launch='';const A7raw=run('compute().modelTarget');c.S.N=60;const A60raw=run('compute().modelTarget');
check('实际值法：星期调整 60 天不变、7 天变',Math.abs(A60-A60raw)<1&&Math.abs(A7-A7raw)>1000,`${A60}/${A60raw} ${A7}/${A7raw}`);
// 用户改异常日：删掉泰橘的标记后满可售 = 实际可售前 29 天
Object.assign(c.S,{method:'sku',launch:''});
run(`store.marks[S.products[1].ref]=[]`);R=run('compute()');
check('删掉异常日后满可售只差延售比例',Math.abs(R.items[1].cumF.slice(0,29).at(-1)-R.items[1].cumA[28])<1);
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
// 合并单品：冷热算一款 = 各自折算后相加
Object.assign(c.S,{method:'sku',launch:'2027-02-26',N:60,stores:1800,rate:100});
run(`{const p=DATA.find(p=>p.name==='阿芙&芭乐上新'),k=n=>skuKey(p,p.skuCups.find(s=>s.name===n));S.products=[{name:'冷',ref:k('粉芭乐葡萄奶'),price:null,anchor:''},{name:'热',ref:k('热粉芭乐葡萄奶'),price:null,anchor:skuDefaultAnchor(p,p.skuCups.find(s=>s.name==='热粉芭乐葡萄奶'))}]}`);
const sep=run('compute()');const two=sep.items[0].cumA[59]+sep.items[1].cumA[59];
check('热饮默认延售参照同名冷饮',run(`S.products[1].anchor`).endsWith('::粉芭乐葡萄奶'));
run(`S.products=[{...S.products[0],name:'芭乐果茶',extra:[S.products[1].ref]}]`);
const mer=run('compute()');
check('合并成一个产品 = 冷热分别算再相加',mer.items.length===1&&Math.abs(mer.items[0].cumA[59]-two)<1&&mer.items[0].parts.length===2,`${mer.items[0].cumA[59]} vs ${two}`);
console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
