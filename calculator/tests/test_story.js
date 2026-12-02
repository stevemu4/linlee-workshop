// 「一页看懂」的拆解：每一步加起来要等于目标；分批每店杯数和目标文档一致；曲线法 稳态 + 红利 = 目标
const {load}=require('./test_model.js'),vm=require('vm');
const c=load(),run=s=>vm.runInContext(s,c);let ok=true;
const check=(n,v,d='')=>{console.log((v?'✓ ':'✗ ')+n+(v?'':'  '+d));if(!v)ok=false};
// 老口径（文档的做法）：果味按原味延售
run(`Object.assign(S,{method:'sku',N:60,stores:1900,rate:100,launch:'2027-03-19',weekdayAdj:true,fullSell:false,adj:100,submitted:null,products:[]});
  {const p=DATA.find(x=>x.name==='龙井上新项目'),y=p.skuCups.find(s=>s.name==='龙井手打柠檬茶');p.skuCups.filter(s=>s.cup==='常规').forEach(s=>S.products.push({name:s.name,ref:skuKey(p,s),price:null,anchor:s===y?'':skuKey(p,y)}))}`);
let st=run('storyData(compute(),[25,45,60])'),R=run('compute()');
const last=x=>x.steps.at(-1).total;
check('龙井：各步相加 = 目标杯数',Math.abs(last(st)-st.final.cups)<1&&Math.abs(st.final.cups-R.modelCups)<1,`${last(st)} ${R.modelCups}`);
check('龙井：去年同期 73.1 万杯，门店 +3.4，延售 +15.0',Math.abs(st.steps[0].value-731000)<2000&&Math.abs(st.steps[1].value-33800)<1500&&Math.abs(st.steps[2].value-149500)<1500,st.steps.map(s=>Math.round(s.value)).join(' '));
check('龙井：三批每店 302 / 103 / 77 杯',st.batches.map(b=>Math.round(b.perStore)).join('/')==='302/103/77',st.batches.map(b=>b.perStore).join('/'));
check('龙井：60 天挪星期总量不变',Math.abs(st.steps.find(s=>s.key==='wd').value)<1);
check('龙井：标出泰橘下架和去年断货',st.events.some(e=>e.day===30&&/下架/.test(e.label))&&st.marks.some(m=>m.from===14&&m.to===25));
check('龙井：结论句写了比参考单品多多少',/比参考单品实际多 \d+%/.test(st.sub)&&/下架后补卖/.test(st.sub),st.sub);
check('老口径没有在售补回、断货补回这两步，也不画在售门店',!st.steps.some(s=>s.key==='sale'||s.key==='fix')&&!st.coverage);
// 满在售（默认）：1800 家
run(`Object.assign(S,{fullSell:true,stores:1800});S.products.forEach(x=>x.anchor='')`);
st=run('storyData(compute(),[25,45,60])');R=run('compute()');
check('满在售：步骤有 门店规模 → 在售补回 → 断货补回 → 下架补卖，相加 = 目标',['raw','store','sale','fix','ext','wd'].every((k,i)=>st.steps[i].key===k)&&Math.abs(last(st)-R.modelCups)<1,st.steps.map(s=>s.key).join());
check('满在售：结论句写口径和老口径对比',/满在售/.test(st.sub)&&/实际动销/.test(st.sub),st.sub);
check('满在售：在售门店小图，参考期最低掉到 6 成左右',st.coverage&&Math.min(...st.coverage.avg.filter(v=>v>0))<.7&&st.coverage.M===1800);
check('标出本次清明、五一和参考期五一',['本次清明','本次五一','参考期五一'].every(l=>st.holidays.some(h=>h.label===l)),JSON.stringify(st.holidays));
run(`S.fullSell=false;S.stores=1900;{const p=DATA.find(x=>x.name==='龙井上新项目'),y=p.skuCups.find(s=>s.name==='龙井手打柠檬茶');S.products.forEach(x=>x.anchor=x.ref.endsWith('泰橘龙井冰柠茶')?skuKey(p,y):'')}`);
check('每天的图 = 目标',Math.abs(st.total-st.final.cups)<1);
// 算式：每店每天 × 门店 × 天数 × 杯均价 = GMV（每店每天只留两位小数，差不超过千分之一）
{const n=k=>parseFloat(st.eq[k].v.replace(/,/g,''));check('算式乘起来 = GMV 目标',st.eq.length===5&&Math.abs(n(0)*n(1)*n(2)*n(3)/st.final.gmv-1)<.002&&Math.abs(n(4)*1e4/st.final.gmv-1)<.001,st.eq.map(e=>e.v).join(' '));
 check('算式保留与目标一致的显示精度，舍入标约等于',st.eq.at(-1).op==='≈'&&st.eq.at(-1).u==='万元'&&/四舍五入/.test(st.eqNote),st.eqNote)}
// 7 天：挪星期有影响；加人工系数和提报，最后一步仍等于提报
run(`S.N=7;S.adj=90;S.adjustReason='测试';`);R=run('compute()');run(`S.submitted=Math.round(compute().modelTarget*1.1)`);
st=run('storyData(compute(),[])');R=run('compute()');
check('7 天：周四挪到周五，前 7 天变多',st.steps.find(s=>s.key==='wd').value>1000);
check('7 天：系数和提报各成一步，合计 = 提报杯数',st.steps.some(s=>s.key==='adj')&&st.steps.some(s=>s.key==='sub')&&Math.abs(last(st)-st.final.cups)<1&&Math.abs(st.final.gmv-R.target)<1);
check('每一步的图层合计都等于该步杯数',st.steps.every(step=>Math.abs(step.total-st.layers.reduce((sum,l)=>sum+l.stages[step.stage].solid.reduce((a,b)=>a+b,0),0))<1e-6));
check('短周期提示首发星期会改杯数',/短周期杯数会随首发星期变化/.test(st.steps.find(s=>s.key==='wd').detail));
// 最后阶段的每天数据 × 杯 = 提报杯数
const fin=st.layers.reduce((s,L)=>s+L.stages.at(-1).solid.concat(L.stages.at(-1).ext).reduce((a,b)=>a+b,0),0);
check('图的最后阶段合计 = 提报杯数',Math.abs(fin-st.final.cups)<1,`${fin} ${st.final.cups}`);
check('在售图保留原始 0 和低动销观测，缺失日期留空',run(`(()=>{
  const ref=skuFind(S.products[0].ref),original=ref.s.dailyStores;
  try{
    ref.s.dailyStores=[0,1,null,...original.slice(3)];
    Object.assign(S,{N:60,fullSell:true});
    const r=compute(),observed=storyData(r).coverage.lines[0].v;
    const item=r.items[0];
    return observed[0]===0&&observed[1]>0&&observed[1]<.01&&observed[2]===null
      &&item.cov[0]>0&&item.cov[1]>.05&&observed[ref.s.delistDay-1]===null;
  }finally{ref.s.dailyStores=original}
})()`));
// 曲线法
run(`Object.assign(S,{method:'curve',N:60,adj:100,submitted:null,sel:new Set([DATA.find(x=>x.name==='龙井上新项目').id])})`);
st=run('storyData(compute(),[25,45,60])');R=run('compute()');
check('曲线法：稳态 + 红利 = 目标杯数',Math.abs(last(st)-R.target/R.price)<1&&st.steps.length===2,`${last(st)} ${R.target/R.price}`);
check('曲线法：结论句有红利占比和减半天数',/红利占 \d+%/.test(st.sub)&&/减半/.test(st.sub),st.sub);
// 没产品、没对标时不出卡片
run(`Object.assign(S,{method:'sku',products:[]})`);check('没产品时不出',run('storyData(compute(),[])')===null);
console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
