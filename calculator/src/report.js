/* ===== report.js：按《XX 上新销售目标》文档的结构导出 Markdown =====
   算得出来的部分（目标表、门店口径、测算依据、分批订货、下单规则）自动填；
   投入、周边、口味、部门分工这些测算台不知道的，留「待填」占位；
   读了去年复盘和明年方案后，由 AI 按槽位（DOC_SLOTS）补写，数字表仍由测算台算。 */
const DOC_TODO='（待填）';
// AI 可以补写的空位：id、位置、要写什么
const DOC_SLOTS=[
  ['intro','开头第三段','项目一句话：主题、是否联名、产品定位和暂定名、周边（来自明年方案）'],
  ['res.invest.last','资源表·投入·去年','去年实际投入（品牌、运营、合计）和 ROI'],
  ['res.invest.next','资源表·投入·本次','明年预算和拆分；没定写「待定」'],
  ['res.merch.last','资源表·周边及联名·去年','去年联名方、周边品类和数量、售罄率/订销比'],
  ['res.merch.next','资源表·周边及联名·本次','明年联名、周边、数量、获取方式；去年踩过的坑怎么避免'],
  ['res.rules.last','资源表·销售规则·去年','去年套餐、折扣、平台补贴、私域玩法及效果'],
  ['res.rules.next','资源表·销售规则·本次','明年套餐、赠饮、加价购、会员玩法'],
  ['res.month.note','资源表·月份·本次（追加）','明年首发前后的节日和档期（春节、情人节、元宵、前后项目），对目标的影响'],
  ['taste','「口味问题决定是否调整目标」段落','去年差评和出品问题（带条数、占比），明年要验证的风险，验证通过/不通过怎么调目标'],
  ['supply','「去年供货与断货」段落（可空）','去年备货、断货、缺货门店的数据和原因，对本目标的影响'],
  ['merch','「周边订货及前3天销售」段落','明年周边数量、单价、获取方式、对应杯数、分配；数量没定写待定并附去年参考；可用 Markdown 表格'],
  ['dept.rd.goal','部门表·研发·对应目标',''],['dept.rd.ops','部门表·研发·操作及时间',''],
  ['dept.region.ops','部门表·大区营运·操作及时间',''],
  ['dept.supply.ops','部门表·供应链·操作及时间',''],
  ['dept.brand.goal','部门表·品牌营销·对应目标',''],['dept.brand.ops','部门表·品牌营销·操作及时间',''],
  ['dept.op.goal','部门表·运营·对应目标',''],['dept.op.ops','部门表·运营·操作及时间',''],
  ['recheck','「传播节奏」表下的说明（可空）','复推、交棒、延长上新周期等安排'],
];
const DOC_KINDS={last:'去年复盘',next:'明年方案',other:'其他资料'};
const docK=c=>Math.round((c||0)/1000)*1000;            // 节点、批次按千杯取整
const docW=c=>(docK(c)/1e4).toFixed(1);                 // 万杯
const docWraw=c=>((c||0)/1e4).toFixed(2);
const docCN=k=>'一二三四五六七八九十'[k-1]||String(k);
const docEsc=s=>String(s??'').replace(/\|/g,'／').replace(/\n/g,'<br>');
const docRow=cells=>'|'+cells.map(docEsc).join('|')+'|';
const docHead=cells=>docRow(cells.map(c=>c.split('<br>').map(x=>`**${x}**`).join('<br>')))+'\n'+docRow(cells.map(()=>'---'));
const docI=v=>String(Math.round(v));                    // 门店数不加千分位，和文档一致
const docMD=iso=>{const d=parseDate(iso);return d?`${d.getUTCMonth()+1}月${d.getUTCDate()}日`:''};
const docD=n=>n>=1?`D${n}`:`D−${1-n}`;                  // D1 = 上线当天，D−1 = 上线前一天
function docProducts(R){
  const scale=R.target/R.modelTarget;
  if(R.method==='sku')return R.items.map(it=>({name:it.prod.name,it,price:it.price,at:n=>n<=0?0:it.cumA[Math.min(n,R.H)-1]*R.adj*scale}));
  return [{name:'新品合计',price:R.price,at:n=>n<=0?0:targetAt(R,n)/R.price}];
}
// 分批的订货提前量：优先用原料页的生产、备仓、补货周期，没填就按配送天数
function docLeads(N){
  const plan=mpSanitizePlan(M.plan),lastMile=mpInt(plan.lastMile)??5,lockAll=plan.lockAll==='1';
  let first=null,later=lockAll?lastMile:null;
  try{
    const T={...matTarget(),N},v=matValidate(),r=matReport(T,matMix(T),v.specs,v.recipes,plan,todayCN());
    const f=r.rows.map(x=>x.firstLead).filter(x=>x!=null),l=r.rows.map(x=>x.later).filter(x=>x!=null);
    if(f.length)first=Math.max(...f);if(l.length)later=Math.max(...l);
  }catch(e){}
  return {first,later,lastMile,lockAll,ends:matBatchEnds(plan.cuts,N).ends};
}
function docMarkdown(R,F){
  F=F&&typeof F==='object'?F:{};const fills=F.fills||{};
  const fill=(id,fb=DOC_TODO)=>{const v=fills[id];return typeof v==='string'&&v.trim()?v.trim():fb};
  const N=R.N,stores=R.nowStores,launch=normDate(S.launch),P=docProducts(R),sku=R.method==='sku',many=P.length>1;
  const kuan=many?`${P.length===2?'两':docCN(P.length)}款`:'新品',date=n=>launch?md(addDays(launch,n-1)):docD(n);
  const tot=n=>P.reduce((s,p)=>s+p.at(n),0),gmv=n=>targetAt(R,n);
  const prices=[...new Set(P.map(p=>+fmt2(p.price)))],priceText=prices.length===1?`${many?kuan+'均':''}暂按${prices[0]}元/杯测算`:P.map(p=>`${p.name}${fmt2(p.price)}元/杯`).join('、')+'测算';
  const adjusted=Math.abs(R.target-R.modelTarget)>.01,out=[];
  const refs=sku?[...new Map(R.items.map(it=>[it.p.id,it.p])).values()]:R.rows.map(r=>r.p);
  const hist=sku?R.items[0]:null,histLaunch=hist?(hist.s.launch||hist.p.launch):null,histYear=histLaunch?histLaunch.slice(0,4):'';

  out.push(`# ${S.name||'未命名项目'}销售目标`,'');
  out.push(P.map((p,i)=>`${p.name}${i?'':N+'天'}建议${docW(p.at(N))}万杯`).join('；')+`；${many?kuan+'合计':'合计'}${docW(tot(N))}万杯、GMV${Math.round(gmv(N)/1e4)}万元。${many?kuan+'均':''}须保留${N}天。`,'');
  out.push(`${launch?`暂定${docMD(launch)}（${weekOf(launch)}）至${docMD(addDays(launch,N-1))}，`:'上线日期待定，'}${docI(stores)}家参与，${priceText}。${sku&&fullSellOn()?`目标按满在售口径（${docI(stores)}家D1至D${N}全程在售、不断货；参考期断货、清货和下架的部分按正常卖补回）`:sku?'目标按参考期实际动销口径（历史断货、清货照实算）':'目标按对标衰减曲线测算'}${adjusted?`；模型参考${fmtW(R.modelTarget)}，提报${fmtW(R.target)}（${R.target>R.modelTarget?'+':''}${((R.target/R.modelTarget-1)*100).toFixed(1)}%），理由：${S.submissionReason.trim()||'待填写'}`:''}。`,'');
  if(fill('intro',''))out.push(fill('intro'),'');
  const srcNames=(F.sources||[]).map(s=>`[${s.title}]`);
  out.push(`参考历史数据：${[...refs.map(p=>`[${p.name}（${p.launch_real||p.launch}）BI 新品日明细]`),...srcNames].join(' ')}`,'');

  /* 一 整体销售目标 */
  const nodes=[...new Set([...NOPTS.filter(n=>n<N),N])];
  out.push('# 一 整体销售目标','');
  out.push(docHead(['累计周期','截至日期',...P.map(p=>`${p.name}/万杯`),...(many?['合计/万杯']:[]),'合计日店均/杯','合计GMV/万元']));
  nodes.forEach(n=>out.push(docRow([n===N?`全期${n}天`:`首${n}天`,date(n),...P.map(p=>docW(p.at(n))),...(many?[(tot(n)/1e4).toFixed(1)]:[]),(tot(n)/stores/n).toFixed(2),String(Math.round(gmv(n)/1e4))])));
  out.push('',`各行均为累计目标，不能相加。日店均＝${many?kuan:''}累计杯量÷${docI(stores)}家÷天数。GMV${prices.length===1?`按${prices[0]}元`:'按各款杯均价'}测算，发生折扣后按实收均价更新。${wdOn()&&R.method!=='curve'?`已按${weekOf(launch)}首发调整每天分布（周末卖得多），${weekdayBasis(R.H)}。`:''}`,'');

  out.push(`## ${many?kuan+'在售':'在售'}要求`,'');
  out.push(docHead(['指标','建议执行标准','责任']));
  out.push(docRow(['参与及保留',`${docI(stores)}家、每店${P.length}款、连续保留D1至D${N}；D${N}前不得主动下架${many?'任一款':''}。`,'大区营运']));
  out.push(docRow([many?'多品同时可售率':'可售率',`首发前${docI(stores)}家完成验收；营业时段${many?'各款同时':''}可售率≥98%，即至少${docI(Math.ceil(stores*.98-1e-9))}家。`,'大区营运主责，供应链协同']));
  out.push('',`${many?'同时':''}可售率＝${many?kuan+'均':''}有可用原料、符合出品标准且可下单的门店数÷${docI(stores)}。每日查单款${many?'及同时':''}可售状态；0销量另查原因，不直接认定为停售。`,'');

  if(sku){
    const pts=[1,21,30,N].filter((n,i,a)=>a.indexOf(n)===i&&n<=N);
    out.push(`## ${histYear}年门店变化及数据口径`,'');
    const PARTS=R.items.flatMap(it=>it.parts);
    out.push(docHead(['节点','全国营业门店',...PARTS.map(it=>`${it.s.name}<br>动销门店及覆盖率`)]));
    pts.forEach(n=>{
      const nat=netStoresOn(addDays(histLaunch,n-1));
      out.push(docRow([`D${n}`,nat?`${docI(nat)}家`:`缺，按${docI(hist.p.store)}家近似`,...PARTS.map(it=>{
        const L=it.s.dailyStores.length,st=it.s.dailyStores[n-1],base=netStoresOn(addDays(it.s.launch||it.p.launch,n-1));
        if(it.s.delistDay&&n>=it.s.delistDay)return '0家 / 已下架';
        if(n>L||st==null)return '—';
        return base?`${docI(st)}家 / ${(st/base*100).toFixed(1)}%`:`${docI(st)}家`;
      })]));
    });
    out.push('');
    if(fullSellOn())out.push(`${histYear}年在售门店随时间下降；本次按${docI(stores)}家D1至D${N}全程在售测算（同时可售率≥98%为最低要求），参考期中途停卖门店按在售门店平均单店补回，假设停卖原因为成本、门店意愿等，而非销量差，须与大区确认。`,'');
    if(!netStoresOn(histLaunch))out.push(fullSellOn()?`${histYear}年没有每天的全国营业门店数，表中按首周单品在销门店最高值（${docI(hist.p.store)}家）近似，只用于看覆盖率和对比口径；满在售按每天在售门店换算，不受这个近似影响。`:`${histYear}年没有每天的全国营业门店数，按首周单品在销门店最高值（${docI(hist.p.store)}家）近似；当时全国门店通常多2%至3%，折算结果略偏高。`,'');
  }

  /* 二 目标测算与校准依据 */
  out.push('# 二 目标测算与校准依据','');
  if(sku){
    const k=R.adj*R.target/R.modelTarget;
    out.push(docHead(['测算项','历史数据及公式','结果']));
    const PP=new Map(P.map(p=>[p.it,p]));
    const FS=fullSellOn(),sumR=(arr,a,b)=>arr.slice(a,b).reduce((x,v)=>x+v,0);
    R.items.forEach(item=>{item.parts.forEach(pt=>{const lab=item.parts.length>1&&pt.s.name!==item.prod.name?`${item.prod.name}·${pt.s.name}`:pt.s.name===item.prod.name?pt.s.name:item.prod.name;
      const y=(pt.s.launch||pt.p.launch).slice(0,4),raw=pt.s.dailyCups.slice(0,pt.L).reduce((a,b)=>a+b,0);
      const conv=netStoresOn(pt.s.launch||pt.p.launch)?`每日按“当日销量÷当日全国营业门店数×${docI(stores)}”换算后相加`:`每日按“当日销量÷${docI(pt.p.store)}家×${docI(stores)}”换算后相加（当时全国营业门店数缺，按首周在销门店最高值近似）`;
      const obs=pt.obs.reduce((a,b)=>a+b,0)*k;
      if(FS){
        const L=Math.min(pt.L,N),rawL=pt.s.dailyCups.slice(0,L).reduce((a,b)=>a+b,0);
        const mk=[...new Set((pt.marks||[]).filter(m=>m.from<=L).map(m=>`D${m.from}${Math.min(m.to,L)>m.from?'至D'+Math.min(m.to,L):''}${m.type==='clearance'?'清货':'断货'}`))];
        out.push(docRow([`${lab}D1至D${L}`,`${y}年${pt.s.name}前${L}天累计${fmtI(rawL)}杯。每日按“当日销量÷当日在售门店数×${docI(stores)}”换算后相加${mk.length?`；${mk.join('、')}按${pt.fillBy}补`:''}。`,`${docW(sumR(pt.actual,0,L)*k)}万杯`]));
        if(pt.L<N)out.push(docRow([`${lab}D${pt.L+1}至D${N}`,`${pt.s.delistDay?`历史第${pt.s.delistDay}天下架，本次卖满${N}天`:`数据只到第${pt.L}天`}，${pt.extHow}往后推。`,`预测${docW(sumR(pt.actual,pt.L,N)*k)}万杯`]));
        return;
      }
      if(pt.L>=N)out.push(docRow([`${lab}${N}天`,`${y}年${pt.s.name}${N}天累计${fmtI(pt.s.dailyCups.slice(0,N).reduce((a,b)=>a+b,0))}杯。${conv}。`,`${docW(pt.cumA[N-1]*k)}万杯`]));
      else if(pt.s.delistDay&&pt.anc&&pt.ratioA!=null){
        const b=skuBase(pt.anc.p,pt.anc.s,R.H,stores);skuExtend(b.v,b.L,R.H);
        const ancSum=b.v.slice(pt.L,N).reduce((a,c)=>a+c,0)*k;
        out.push(docRow([`${lab}D1至D${pt.L}`,`${y}年${pt.s.name}累计${fmtI(raw)}杯。${conv}。`,`${docWraw(obs)}万杯`]));
        out.push(docRow([`${lab}D${pt.L+1}至D${N}`,`历史第${pt.s.delistDay}天下架，无后${N-pt.L}天实绩。以D${Math.max(1,pt.L-7)}至D${pt.L} ${pt.s.name}/${pt.anc.s.name}归一销量比${pt.ratioA.toFixed(3)}，乘${pt.anc.s.name}D${pt.L+1}至D${N}归一销量${docWraw(ancSum)}万杯。`,`预测${docWraw(ancSum*pt.ratioA)}万杯`]));
      }else out.push(docRow([`${lab}${N}天`,`${y}年${pt.s.name}前${pt.L}天累计${fmtI(raw)}杯。${conv}；第${pt.L+1}天起按自身曲线外推。`,`${docW(pt.cumA[N-1]*k)}万杯（含外推）`]));
});
      if(item.parts.length>1)out.push(docRow([`${item.prod.name}合计`,`${item.parts.map(pt=>pt.s.name).join('＋')}分别折算后相加，算一个产品。`,`${docW(PP.get(item).at(N))}万杯`]));
    });
    if(R.fullTarget&&Math.abs(R.fullTarget/R.modelTarget-1)>.005)out.push(docRow(FS?['按参考期实际动销（对比）',`每日按“当日销量÷当日全国营业门店数×${docI(stores)}”换算${hist&&!netStoresOn(histLaunch)?`（当时全国营业门店数缺，按${docI(hist.p.store)}家近似）`:''}，断货、清货照实算，下架后按自身曲线推。只用于说明满在售多出来的量，不用于考核和备货。`,`${(R.fullCups*R.target/R.modelTarget/1e4).toFixed(1)}万杯`]:['满在售参考',`${docI(stores)}家全程在售、不断货时的量：每日按当日在售门店换算，断货清货按同项目单品补。只作参考，不用于考核和备货。`,`${(R.fullCups*R.target/R.modelTarget/1e4).toFixed(1)}万杯`]));
    if(wdOn())out.push(docRow(['首发星期',`${histYear}年${weekOf(histLaunch)}首发，本次${weekOf(launch)}首发；按全国星期系数（周一0.77…周六1.36）挪每天分布，${weekdayBasis(R.H)}。`,`首日${docW(tot(1))}万杯`]));
    out.push(docRow([many?'项目合计':'合计',`${P.map(p=>`${p.name}${docW(p.at(N))}`).join('＋')}＝${docW(tot(N))}万杯${S.adj!==100?`，含人工系数${S.adj}%`:''}${adjusted?`，按提报比例${((R.target/R.modelTarget)*100).toFixed(1)}%`:''}。`,`${(tot(N)/1e4).toFixed(1)}万杯<br>${Math.round(gmv(N)/1e4)}万元`]));
    out.push(docRow(['节点及分批',`各款按逐日曲线累计；节点与批次仅显示时取整，计算使用完整精度。`,'见销售目标<br>及分批订货表']));
    out.push('',FS?`目标按满在售，比按参考期实际动销多${pct(R.modelCups/R.fullCups-1)}，多出的部分来自在售门店、断货清货和下架后补回；未加口味改善增量。`:'目标按参考期实际动销（历史动销条件下的基准），未加可售或口味改善增量。','');
    R.items.forEach(item=>item.parts.filter(pt=>pt.s.delistDay&&pt.s.delistDay<=N).forEach(pt=>out.push(`${item.parts.length>1?item.prod.name+'·'+pt.s.name:item.prod.name}含下架后补卖预测（${docW(sumR(pt.actual,pt.L,N)*k)}万杯），暂未扣除对同项目其他款的分流。`,'')));
    out.push(`须用上线后的实际数据校正，不能将${(tot(N)/1e4).toFixed(1)}万杯视为已验证销量。`,'');
  }else{
    out.push('```',formulaText(R),'```','');
  }

  out.push('## 门店与资源变化','');
  out.push(docHead(['项目',`${histYear||'历史'}年${refs.map(p=>p.name).join('、')}实际`,'本次计划及处理']));
  if(sku){
    const all=refs.flatMap(p=>(p.skuCups||[]).map(s=>s.name)),used=new Set(R.items.flatMap(it=>it.parts.map(x=>x.s.name))),drop=all.filter(n=>!used.has(n));
    out.push(docRow(['产品及门店',`${all.join('、')}共${all.length}款；${netStoresOn(histLaunch)?`首日营业门店${docI(netStoresOn(histLaunch))}家`:`首日在销门店${docI(Math.max(...R.items.flatMap(it=>it.parts.map(x=>x.s.dailyStores[0]||0))))}家（全国营业门店数缺）`}。`,`${P.map(p=>p.name).join('＋')}${many?kuan:''}，${docI(stores)}家参与。${many?'各款分别测算':'按单品测算'}${drop.length?`，排除${drop.join('、')}销量`:''}。`]));
  }else out.push(docRow(['产品及门店',DOC_TODO,`${docI(stores)}家参与。`]));
  out.push(docRow(['投入',fill('res.invest.last'),fill('res.invest.next')]),docRow(['周边及联名',fill('res.merch.last'),fill('res.merch.next')]),docRow(['销售规则',fill('res.rules.last'),fill('res.rules.next')]));
  if(histLaunch&&launch){
    const d0=parseDate(histLaunch),same=`${launch.slice(0,4)}-${histLaunch.slice(5)}`,gap=diffDays(launch,same);
    out.push(docRow(['月份',`${d0.getUTCFullYear()}年${d0.getUTCMonth()+1}月${d0.getUTCDate()}日（${weekOf(histLaunch)}）首发。`,`暂定${launch.slice(0,4)}年${+launch.slice(5,7)}月${+launch.slice(8)}日（${weekOf(launch)}），${gap===0?'同一天':gap<0?`提前${-gap}天`:`推后${gap}天`}。人工系数暂按${(S.adj/100).toFixed(2)}。${fill('res.month.note','')?'<br>'+fill('res.month.note'):''}`]));
  }
  out.push('','## 口味问题决定是否调整目标','',fill('taste',`${DOC_TODO}上一次的差评和口味问题；验证解决后才提交上调，没解决就下调，幅度由联合评审确定。`),'');
  if(fill('supply',''))out.push(`## ${histYear||'去年'}年供货与断货对目标的影响`,'',fill('supply'),'');

  /* 三 分批订货 */
  const ld=docLeads(N),ends=ld.ends,bs=ends.map((b,i)=>({k:i+1,from:i?ends[i-1]+1:1,to:b}));
  const bc=(p,b)=>p.at(b.to)-p.at(b.from-1),bt=b=>P.reduce((s,p)=>s+bc(p,b),0),T=tot(N);
  const list=bs.map(b=>(bt(b)/1e4).toFixed(1)+'万').join('、'),dec=bs.every((b,i)=>!i||bt(b)<=bt(bs[i-1]));
  out.push(`# 三 ${bs.length>1?docCN(bs.length)+'批':''}订货与周边备货`,'');
  out.push(ld.lockAll?`**总部一次锁定${N}天所需原料，建议按${(T/1e4).toFixed(1)}万杯可出杯量准备；门店分${docCN(bs.length)}批订货。${bs.length>1?`${docCN(bs.length)}批计划为${list}杯${dec?'，按需求及覆盖天数递减':''}。`:''}最终采购量须随联审目标同步确认。**`
    :`**原料按${(T/1e4).toFixed(1)}万杯准备，分${docCN(bs.length)}批订货${bs.length>1?`：${list}杯`:''}。最终采购量须随联审目标同步确认。**`,'');
  out.push(docHead(['批次','订货及到店','覆盖销售期',...P.map(p=>`${p.name}<br>万杯`),...(many?['合计<br>万杯']:[]),'占比','每店<br>杯']));
  bs.forEach(b=>{
    const order=b.k===1?(ld.first!=null?`${docD(1-ld.first)}前订货`:'订货日待补（原料页填生产、备仓周期）'):(ld.later!=null?`${docD(b.from-ld.later)}订货`:'订货日待补');
    out.push(docRow([`第${docCN(b.k)}批`,`${order}<br>${b.k===1?'上线前到店':docD(b.from)+'前到店'}`,`D${b.from}至D${b.to}${launch?`<br>${md(addDays(launch,b.from-1))}至${md(addDays(launch,b.to-1))}`:''}`,...P.map(p=>(bc(p,b)/1e4).toFixed(1)),...(many?[(bt(b)/1e4).toFixed(1)]:[]),(bt(b)/T*100).toFixed(1)+'%',fmtI(bt(b)/stores)]));
  });
  out.push(docRow(['合计',ld.lockAll?'总部一次锁定<br>门店分批提货':'分批生产订货',bs.map(b=>b.to-b.from+1).join('＋')+'天',...P.map(p=>(docK(p.at(N))/1e4).toFixed(1)),...(many?[(T/1e4).toFixed(1)]:[]),'100%',fmtI(T/stores)]));
  out.push('');
  const o2=bs[1]&&ld.later!=null?bs[1].from-ld.later:null;
  out.push(`${ld.later!=null?`按${ld.later}天到货周期暂排`:'补货周期待补'}${o2!=null?`，第二批D${o2}开放订货不代表D${o2}到店`:''}。首批须覆盖至D${bs[0].to}；时效超过${ld.later??ld.lastMile}天，须提前安排区域仓及调拨。`,'');
  out.push('各批是销售需求计划，不能不扣库存直接重复下单。','');

  out.push('## 大区确认及下单规则','');
  out.push(docHead(['时间','必须完成的操作','检查结果']));
  out.push(docRow(['D−14至D−7',`逐店确认${docI(stores)}家、${kuan}${N}天保留承诺、分SKU目标及首批订量。按店历史售速分配，不能每店等量压货。`,`门店名单、${kuan}订量及负责人全部确认。`]));
  bs.slice(1).forEach(b=>{const o=b.from-(ld.later??ld.lastMile);out.push(docRow([`D${Math.max(1,o-3)}至D${o}`,`人工复核${kuan}销量、可用库存、在途与可售状态；D${o}开放第${docCN(b.k)}批，大区当日逐店确认订单。`,`第${docCN(b.k)}批订货确认率100%，D${b.from}前到店；缺货风险门店单列调拨。`]))});
  out.push('',`净订货杯量＝预计到下批到货前的需求＋1天安全库存－可用库存－已确认在途，低于0按0。${ld.lockAll?'总部锁定后以已采购量为上限，不预设可追加采购。':''}变更由大区确认。`,'');
  out.push('## 周边订货及前3天销售','',fill('merch',DOC_TODO+'周边数量、单价、前 3 天消耗和对应杯数。'),'');

  out.push('# 四 部门执行标准与复推安排','');
  out.push(docHead(['部门','对应目标','操作及时间']));
  out.push(docRow(['研发',fill('dept.rd.goal'),fill('dept.rd.ops')]));
  out.push(docRow(['大区营运',`${docI(stores)}家${kuan}保留${N}天；${many?'同时':''}可售率≥98%即${docI(Math.ceil(stores*.98-1e-9))}家；${bs.length>1?docCN(bs.length)+'批':''}订货确认率100%。`,fill('dept.region.ops')]));
  out.push(docRow(['供应链',`按联审总量${ld.lockAll?'锁定原料':'备料'}，当前建议${(T/1e4).toFixed(1)}万杯可出杯量${bs.length>1?`；${docCN(bs.length)}批${bs.map(b=>(bt(b)/1e4).toFixed(1)).join('/')}万杯`:''}。`,fill('dept.supply.ops')]));
  out.push(docRow(['品牌营销',fill('dept.brand.goal'),fill('dept.brand.ops')]),docRow(['运营',fill('dept.op.goal',`新品${(T/1e4).toFixed(1)}万杯、GMV${Math.round(gmv(N)/1e4)}万元；套餐按实际SKU计杯，GMV不重复统计。`),fill('dept.op.ops')]));
  // 传播节奏：阶段日期来自方案，每段的杯量和 GMV 按目标曲线算
  const phases=docPhases(F.phases,launch,N);
  if(phases.length){
    const rng=(a,b)=>{const x=Math.max(1,a),y=Math.min(N,b);return y<x?null:{cups:tot(y)-tot(x-1),gmv:gmv(y)-gmv(x-1)}};
    out.push('','## 传播节奏与阶段指标','');
    out.push(docHead(['阶段','执行内容','阶段目标']));
    let last=0;
    const unassigned=(from,to)=>{if(to<from)return;const r=rng(from,to);if(!r)return;out.push(docRow([`未分配传播阶段<br>${md(addDays(launch,from-1))}至${md(addDays(launch,to-1))}（D${from}至D${to}）`,'方案未覆盖这段日期，暂按目标曲线列示销售需求，传播安排待确认。',`${many?kuan+'合计':''}${(r.cups/1e4).toFixed(1)}万杯、GMV约${Math.round(r.gmv/1e4)}万元。`]))};
    phases.forEach(ph=>{if(ph.d1>last+1)unassigned(last+1,ph.d1-1);const r=rng(ph.d1,ph.d2);last=Math.max(last,Math.min(N,ph.d2));
      out.push(docRow([`${ph.name}<br>${md(ph.from)}至${md(ph.to)}（${docD(ph.d1)}至${docD(ph.d2)}）`,ph.content+(ph.budget?`传播预算${ph.budget}。`:''),r?`${many?kuan+'合计':''}${(r.cups/1e4).toFixed(1)}万杯、GMV约${Math.round(r.gmv/1e4)}万元。`:'上线前，不计销量。']))});
    unassigned(last+1,N);
    out.push('','各阶段杯量按目标曲线拆分，含未分配传播阶段，计入'+N+'天目标。'+(fill('recheck','')?'\n\n'+fill('recheck'):''),'');
  }else out.push('','## 二次复推排期与指标（如有）','',fill('recheck'),'');
  const ai=Object.values(fills).some(v=>typeof v==='string'&&v.trim());
  out.push(`---`,`测算台导出 · ${methodName(R.method)} · 数据截至 ${ASOF} · ${todayCN()}。`+(ai?`资源、口味、周边、部门执行由 AI 按${(F.sources||[]).map(s=>`《${s.title}》`).join('')||'资料'}补写，生成后须人工核对；「待定」项须联审确认。`:'标「待填」的是测算台算不出来的，要人工补。'));
  if(F.basis&&typeof docBasis==='function'&&F.basis!==docBasis(R))out.push('注意：测算参数或资料在补写后有变化；数字表为当前测算，AI 文字须重新核对。');
  return out.join('\n');
}
// 阶段：日期转成第几天，丢掉无效和上线 N 天后的
function docPhases(list,launch,N){
  if(!Array.isArray(list)||!launch)return [];
  return list.map(p=>{const from=normDate(p?.from),to=normDate(p?.to);if(!from||!to||to<from)return null;
    return {name:String(p.name||'阶段').slice(0,20),content:String(p.content||'').trim().replace(/[。]?$/,'。').slice(0,600),budget:String(p.budget||'').slice(0,20),from,to,d1:diffDays(from,launch)+1,d2:diffDays(to,launch)+1}})
    .filter(p=>p&&p.d1<=N).sort((a,b)=>a.d1-b.d1).slice(0,8);
}
function docOrToast(){
  const R=compute();
  if(R.error){toast(R.error);return null}
  if(!R.rows.length){toast(R.method==='sku'?'先加本次产品':'先选对标');return null}
  if(R.target==null){toast('目标还没算出来');return null}
  try{return docMarkdown(R,S.doc)}catch(e){console.error(e);toast('生成文档出错了：'+e.message);return null}
}
$('#exportDoc').onclick=()=>{closeMenus();const t=docOrToast();if(t)download(new Blob([t],{type:'text/markdown;charset=utf-8'}),filename((S.name||'测算')+'销售目标')+'.md')};
$('#copyDoc').onclick=()=>{closeMenus();const t=docOrToast();if(t)copy(t,'目标文档')};
