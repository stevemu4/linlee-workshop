/* ===== materials-ui.js：原料页 ===== */
let matSub='recipe',matLast=null;
const matNum=(v,d=0)=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('zh-CN',{maximumFractionDigits:d});
const matSmall=(v,unit)=>v==null||!Number.isFinite(v)?'—':unit==='个'?matNum(v,1)+' 个':v<1000?matNum(v,0)+(unit==='g'?' g':' ml'):matNum(v/1000,2)+(unit==='g'?' kg':' L');
const matAmount=(v,unit)=>v==null||!Number.isFinite(v)?'待补':unit==='g'?matNum(v/1000,1)+' kg':unit==='ml'?matNum(v/1000,1)+' L':matNum(v,0)+' 个';
function matStatus(s){$('#matStatus').textContent=s||''}

function renderMatTarget(T){
  const follow=M.N===null;
  $('#matDays').innerHTML=`<span class="sub">天数</span><div class="seg">${[['follow',`跟随目标页（${S.N} 天）`],...NOPTS.map(n=>[n,n+' 天'])].map(([k,l])=>`<button type="button" data-days="${k}" aria-pressed="${k==='follow'?follow:!follow&&M.N===k}">${l}</button>`).join('')}</div><input class="inp num" id="matN" type="number" min="1" max="90" step="1" value="${T.N}" aria-label="自定义测算天数">`;
  $('#matTier').innerHTML=T.tiers.map((t,i)=>`<button type="button" data-tier="${i}" aria-pressed="${M.tier===i}">${t.label}</button>`).join('');
  $('#customWrap').hidden=M.tier!==4;
  if(document.activeElement!==$('#matCustom'))$('#matCustom').value=M.customCups??'';
  const c=T.chosen;
  if(T.error&&!(c.custom&&c.cups!=null))$('#matBig').innerHTML=`<span>目标还没算出来：${esc(T.error)}</span> <button class="btn sm" type="button" data-go="calc">去目标页</button>`;
  else if(c.cups==null)$('#matBig').innerHTML='<span>填一个总杯数，原料按这个数算。</span>';
  else $('#matBig').innerHTML=`<strong class="num">${fmtI(c.cups)}<small>杯</small></strong><span>${c.custom?'自定义总杯数':`${c.label} 档，${T.N} 天${follow?'':'模型'} ${fmtW(c.gmv)} ÷ ${fmt2(T.price)} 元`}${T.stores?`，${fmtI(T.stores)} 家门店`:''}</span>`;
}
function matEditorHTML(kind){
  const unitSel=(v,label)=>`<select data-f="unit" aria-label="${label}">${['g','ml','个'].map(u=>`<option ${v===u?'selected':''}>${u}</option>`).join('')}</select>`;
  const tempSel=(v,label)=>`<select data-f="temp" aria-label="${label}">${[['','—'],['冷','冷'],['热','热']].map(([k,l])=>`<option value="${k}" ${v===k?'selected':''}>${l}</option>`).join('')}</select>`;
  if(kind==='recipe'){
    if(!M.recipe.length)return '<tbody><tr><td class="empty"><b>还没有配方</b>导入研发给的配方表、用图片识别，或者点下面「加一行」手填。不会按饮品名猜配方。</td></tr></tbody>';
    return `<thead><tr>${MAT_RECIPE_FIELDS.map(([,t])=>`<th>${t}</th>`).join('')}<th></th></tr></thead><tbody>${M.recipe.map((r,i)=>`<tr data-kind="recipe" data-row="${i}">${MAT_RECIPE_FIELDS.map(([k,t,type])=>{const l=`配方第${i+1}行${t}`;return `<td>${type==='unit'?unitSel(r.unit,l):k==='temp'?tempSel(r.temp,l):`<input data-f="${k}" aria-label="${l}" value="${esc(r[k])}" ${type==='number'?'class="n" inputmode="decimal"':k==='drink'||k==='name'||k==='note'?'class="w"':''}>`}</td>`}).join('')}<td><button class="del" type="button" data-del="recipe" data-row="${i}" aria-label="删除第${i+1}行">删除</button></td></tr>`).join('')}</tbody>`;
  }
  if(!M.specs.length)return '<tbody><tr><td class="empty"><b>还没有原料规格</b>导入供应链给的规格表，或者手填。</td></tr></tbody>';
  const title=k=>{const f=MAT_SPEC_FIELDS.find(x=>x[0]===k);return f[1]+(k==='yield'||k==='loss'?'（%）':'')};
  const cols=MAT_SPEC_GROUPS.flatMap(([,ks])=>ks);
  return `<thead><tr>${MAT_SPEC_GROUPS.map(([g,ks])=>`<th class="grp" colspan="${ks.length}">${g}</th>`).join('')}<th class="grp"></th></tr><tr>${cols.map(k=>`<th>${title(k)}</th>`).join('')}<th></th></tr></thead><tbody>${M.specs.map((s,i)=>`<tr data-kind="spec" data-row="${i}">${cols.map(k=>{const num=MAT_SPEC_FIELDS.find(x=>x[0]===k)[2]==='number';return `<td><input data-f="${k}" aria-label="规格第${i+1}行${title(k)}" value="${esc(s[k])}" ${num?'class="n" inputmode="decimal"':k==='name'||k==='note'?'class="w"':''}></td>`}).join('')}<td><button class="del" type="button" data-del="spec" data-row="${i}" aria-label="删除第${i+1}行">删除</button></td></tr>`).join('')}</tbody>`;
}
function renderMatEditors(){
  $('#matRecipes').innerHTML=matEditorHTML('recipe');$('#matSpecs').innerHTML=matEditorHTML('spec');
  $('#cntRecipe').textContent=M.recipe.length||'';$('#cntSpec').textContent=M.specs.length||'';
  $$('#matSubtabs [data-sub]').forEach(b=>b.setAttribute('aria-selected',b.dataset.sub===matSub));
  ['recipe','spec','mix'].forEach(k=>$('#sub-'+k).hidden=k!==matSub);
}
function renderMatMix(T,mix,report){
  $$('#matMixMode [data-mix]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mix===M.mix));
  $('#matBenchSource').value=M.bench;$('#matBenchLabel').hidden=!['temp','sku'].includes(M.mix);
  $('#matMixHelp').textContent=[{temp:'按对标单品里热饮的杯量占比分冷热，同温度的几款平均分。',sku:'给每款饮品指定一个对标单品，按日均杯量求占比。同名单品会自动对上。',equal:'每款（冷热各算一款）平均分。',manual:'自己填每款占比，合计 100%。'}[M.mix],...mix.notes].join(' ');
  if(!mix.products.length){$('#matMix').innerHTML='<tbody><tr><td class="empty">填了配方以后，这里按饮品列出占比。</td></tr></tbody>';return}
  const basis=p=>{
    if(M.mix==='sku')return `<select data-map="${esc(p)}" aria-label="${esc(p)}参考单品"><option value="">${(mix.links[p]||[]).length&&!M.mapping[p]?'自动：同名单品':'选参考单品'}</option>${mix.candidates.map(c=>`<option value="${esc(c.id)}" ${M.mapping[p]===c.id?'selected':''}>${esc(c.project+'｜'+c.name)}</option>`).join('')}</select>`;
    return `<span class="sub">${M.mix==='temp'?(p.endsWith('｜热')?'热饮':p.endsWith('｜冷')?'冷饮':'没填冷热'):'—'}</span>`;
  };
  $('#matMix').innerHTML=`<thead><tr><th>饮品｜冷热</th><th class="r">占比（%）</th><th class="r">杯数</th><th>依据</th></tr></thead><tbody>${mix.products.map(p=>`<tr><td>${esc(p)}</td><td class="r"><input class="inp num" type="number" min="0" max="100" step="any" data-share="${esc(p)}" aria-label="${esc(p)}占比" value="${M.mix==='manual'?esc(M.manual[p]??''):mix.shares[p]==null?'':+(mix.shares[p]*100).toFixed(2)}" ${M.mix==='manual'?'':'disabled'}></td><td class="r num">${report.cups!=null&&report.mixOK?fmtI(report.cups*mix.shares[p]):'—'}</td><td>${basis(p)}</td></tr>`).join('')}</tbody>`;
}
function renderBoard(r,errs){
  const c=r.cups,b=r.bottleneck,k=r.kitMin,f=r.firstLatest,fd=f?diffDays(f,r.today):null;
  const kpi=(label,value,small,hot)=>`<div><span>${label}</span><strong class="num${hot?' hot':''}">${value}</strong><small>${small}</small></div>`;
  $('#boardBar').innerHTML=`<div class="board-bar">${
    kpi('目标杯数',c==null?'—':fmtI(c),`${esc(r.target?.label||'')} 档，${r.T.N} 天`)+
    kpi('全家桶单店能卖',k?fmt1(k.kitDays)+' 天':'待补',k?`最先用完：${esc(k.s.name)}`:'规格表填组成箱数',k&&k.kitDays<r.T.N)+
    kpi('已定首批能撑',b==null?'待填':r.bottleneckDays!=null?`约 ${fmt1(r.bottleneckDays)} 天`:fmtI(b)+' 杯',b==null?'备货表填已定首批':`${fmtI(b)} 杯，瓶颈 ${esc(r.bottleneckNames.join('、'))}`,b!=null&&r.bottleneckDays!=null&&r.bottleneckDays<r.coverage)+
    kpi('首批最晚下单',f?md(f):'待补',f?(fd<0?`已过 ${-fd} 天，${esc(r.firstNames.join('、'))}`:`还有 ${fd} 天，${esc(r.firstNames.join('、'))}`):'规格表填生产和备仓周期',fd!=null&&fd<0)+
    kpi('补货缺口',r.maxGap==null?'待补':r.maxGap>0?r.maxGap+' 天':'不缺',r.end?`首批到第 ${r.coverage} 天，${md(r.end)} 用完`:'先填上线日',r.maxGap>0)}</div>`;
  $('#matErrors').innerHTML=errs.map(([t,c])=>`<div class="note${c?' '+c:''}">${esc(t)}</div>`).join('');
  if($('#stockBox').contains(document.activeElement)&&document.activeElement.dataset.stock)return; // 正在填表时不重画，免得光标跳走
  const bt=batchTable(r);
  if(!r.rows.length){$('#stockBox').innerHTML=bt+'<p class="empty"><b>还没有原料</b>先在上面填配方和规格。</p>';return}
  const idx=x=>M.specs.indexOf(x.src);
  const inp=(x,f)=>{const i=idx(x);return i<0?'<span class="miss">先补规格</span>':`<input type="number" min="0" step="1" data-stock="${i}" data-f="${f}" aria-label="${esc(x.s.name)}${f==='stockSales'?'已定首批销售箱':'组成箱数'}" value="${esc(x.s[f]??'')}" placeholder="待补">`};
  const name=x=>`<b>${esc(x.s.name)}</b><small>${x.pack?`${matNum(x.pack.size)}${x.pack.unit}/${esc(x.pack.label)}，${x.selling??'?'} 个/销售箱，${x.incoming??'?'} 个/来货箱`:'规格待补'}</small>${x.notes.length?`<small class="risk" style="font-weight:500">${esc(x.notes.join('；'))}${x.needDensity&&idx(x)>=0?` <button class="btn sm" type="button" data-density="${idx(x)}">按 1g = 1ml 算</button>`:''}</small>`:''}${x.hints.length?`<small>${esc(x.hints.join('；'))}</small>`:''}`;
  const yields=r.rows.map(x=>`<tr><td>${name(x)}</td><td class="r num">${x.netUsing==null?'—':matNum(x.netUsing,2)+' '+x.pack.unit}<small>${x.shareUsed>0&&x.shareUsed<.999?`用在 ${pct(x.shareUsed)} 的杯里`:''}</small></td><td class="r num">${matNum(x.cupsPerPack,1)}</td><td class="r num">${matNum(x.cupsPerSell)}</td><td class="r">${inp(x,'kitBoxes')}</td><td class="r num"><b>${matNum(x.cupsPerKit)}</b></td><td class="r num ${x.kitDays!=null&&x.kitDays<r.T.N?'risk':''}">${x.kitDays==null?'—':fmt1(x.kitDays)+' 天'}<small>${x.storeDailyUsing==null?'':'单店每天 '+fmt1(x.storeDailyUsing)+' 杯'}</small></td></tr>`).join('');
  const stock=r.rows.map(x=>`<tr><td><b>${esc(x.s.name)}</b></td>
    <td class="r num">${x.firstDemand==null?'—':matAmount(x.firstDemand,x.pack.unit)}<small>${x.firstDemand==null||!x.pack?'':matNum(matCeil(x.firstDemand/x.pack.size))+' '+esc(x.pack.label)}</small></td>
    <td class="r num"><b>${x.recommend==null?'—':matNum(x.recommend)}</b><small>${x.recommend==null?'':x.reason+(x.recommendIncoming!=null?`，≈ ${matNum(x.recommendIncoming)} 来货箱`:'')}</small></td>
    <td class="r">${inp(x,'stockSales')}</td>
    <td class="r num">${x.reserved==null?'—':matNum(x.reserved)}</td>
    <td class="r num">${x.single==null?'—':x.single<0?`<span class="risk">差 ${matNum(-x.single)}</span>`:matNum(x.single)}</td>
    <td class="r num">${x.capacity==null?'—':matNum(x.capacity)}<small>${x.capacity!=null&&x.targetCups>0?'目标的 '+pct(x.capacity/x.targetCups):''}</small></td></tr>`).join('');
  const multi=r.batches.length>1;
  const per=multi?`<h3 class="mini">每批要多少 <span class="sub">单位：销售箱；第 1 批含全家桶铺货下限${r.lockAll?'；后面几批跟首批一起生产':''}</span></h3>
    <div class="scroll stk" tabindex="0" role="region" aria-label="每批原料"><table><thead><tr><th>原料</th>${r.batches.map(b=>`<th class="r">第 ${b.k} 批<small>D${b.from}–D${b.to}</small></th>`).join('')}<th class="r">合计</th><th class="r">${r.T.N} 天按目标要用</th></tr></thead><tbody>${r.rows.map(x=>{const tot=x.batches.every(b=>b.sales!=null)?x.batches.reduce((s,b)=>s+b.sales,0):null;return `<tr><td><b>${esc(x.s.name)}</b></td>${x.batches.map(b=>`<td class="r num">${b.sales==null?'—':matNum(b.sales)}<small>${b.incoming!=null?'≈ '+matNum(b.incoming)+' 来货箱':''}${b.k>1&&b.latest?`<br><span class="${b.late?'risk':''}">${md(b.latest)} 前下单</span>`:''}</small></td>`).join('')}<td class="r num"><b>${tot==null?'—':matNum(tot)}</b></td><td class="r num">${x.demand==null?'—':matAmount(x.demand,x.pack.unit)}</td></tr>`}).join('')}</tbody></table></div>`:'';
  $('#stockBox').innerHTML=bt+`<h3 class="mini">每份能出几杯 <span class="sub">对应供应链表的单份 / 整箱 / 套装可出杯数</span></h3>
    <div class="scroll stk" tabindex="0" role="region" aria-label="出杯核对"><table><thead><tr><th>原料</th><th class="r">单杯用量</th><th class="r">一份出杯</th><th class="r">一销售箱</th><th class="r">组成箱数</th><th class="r">一套全家桶</th><th class="r">全家桶单店能卖</th></tr></thead><tbody>${yields}</tbody></table></div>
    <h3 class="mini">首批备多少 <span class="sub">单位：销售箱；首批管第 1–${r.coverage} 天</span></h3>
    <div class="scroll stk" tabindex="0" role="region" aria-label="首批备货表"><table><thead><tr><th>原料</th><th class="r">首批要用</th><th class="r">建议首批</th><th class="r">已定首批</th><th class="r">全家桶预留</th><th class="r">单链</th><th class="r">能撑杯数</th></tr></thead><tbody>${stock}</tbody></table></div>${per}${stockChart(r)}`;
}
// 分批：每批多少杯、每店多少杯（看门店压力）、最晚哪天下单
function batchTable(r){
  if(r.cups==null||!r.batches.length)return '';
  const maxPer=Math.max(...r.batches.map(b=>b.perStore||0));
  return `<h3 class="mini">分几批 <span class="sub">${r.batchAuto?'按天数自动分':'按你填的切点分'}；每店杯数大说明门店一次要收、要放的货多</span></h3>
    <div class="scroll stk" tabindex="0" role="region" aria-label="分批"><table><thead><tr><th>批次</th><th>管哪几天</th><th>到店</th><th class="r">杯数</th><th class="r">每店</th><th class="r">每店每天</th><th>最晚下单</th></tr></thead><tbody>${r.batches.map(b=>{const late=b.latest&&b.latest<r.today;return `<tr><td><b>第 ${b.k} 批</b></td><td>D${b.from}–D${b.to}<small>${b.days} 天</small></td><td class="num">${b.arriveBy?md(b.arriveBy)+(b.k===1?' 上线前':' 前'):'—'}</td><td class="r num">${fmtI(b.cups)}</td><td class="r num${b.perStore===maxPer&&r.batches.length>1?' press':''}">${b.perStore==null?'—':fmtI(b.perStore)+' 杯'}</td><td class="r num">${b.perStore==null?'—':fmt1(b.perStore/b.days)}</td><td class="num ${late?'risk':''}">${b.latest?md(b.latest)+(late?' 已过':''):'待补'}<small>${b.latest&&b.names.length?esc(b.names.join('、')):b.k===1?'规格表补生产和备仓周期':'规格表补补货周期'}</small></td></tr>`}).join('')}</tbody></table></div>`;
}
function svgBox(label,h,content){return `<div class="scroll mp-chart" tabindex="0" role="region" aria-label="${esc(label)}" style="border:0"><svg viewBox="0 0 1000 ${h}" role="img"><title>${esc(label)}</title>${content}</svg></div>`}
function stockChart(r){
  const rows=r.rows.filter(x=>x.stock!==null);if(!rows.length)return '';
  const max=Math.max(1,...rows.map(x=>x.stock))*1.12,left=200,width=680,h=20+rows.length*36;let b='';
  rows.forEach((x,i)=>{const y=10+i*36,reserve=Math.min(x.stock,x.reserved??0),single=Math.max(0,x.stock-reserve);
    b+=`<text x="186" y="${y+16}" text-anchor="end">${esc(x.s.name)}</text><rect x="${left}" y="${y}" width="${reserve/max*width}" height="22" rx="3" fill="var(--mp-kit)"/><rect x="${left+reserve/max*width}" y="${y}" width="${single/max*width}" height="22" rx="3" fill="${x.reserved===null?'var(--line-strong)':'var(--bad)'}"/><text class="mut" x="${left+x.stock/max*width+8}" y="${y+16}">${matNum(x.stock)} 箱</text>`});
  return `<p class="mp-legend"><span><i style="background:var(--mp-kit)"></i>全家桶预留</span><span><i style="background:var(--bad)"></i>单链</span><span><i style="background:var(--line-strong)"></i>没填全家桶时只画总量</span></p>`+svgBox('首批备货构成（销售箱）',h,b);
}
function timeline(r){
  if(!r.launch||!r.decision||!r.end||r.errors.length)return '';
  const withArr=r.rows.filter(x=>x.arrival);if(!withArr.length)return '';
  const dates=[r.launch,r.decision,r.end,r.start,...withArr.map(x=>x.arrival)].sort(),start=addDays(dates[0],-2),end=addDays(dates.at(-1),3),span=diffDays(end,start),x=d=>200+diffDays(d,start)/span*700,h=96+r.rows.length*42;let b='';
  for(let n=0;n<=span;n+=Math.max(1,Math.ceil(span/8))){const d=addDays(start,n),xx=x(d);b+=`<line x1="${xx}" x2="${xx}" y1="70" y2="${h-26}" stroke="var(--line)"/><text class="mut" x="${xx}" y="${h-8}" text-anchor="middle">${md(d)}</text>`}
  [[r.launch,'上线',16],[r.decision,'决策',36],[r.end,'首批用完',56]].forEach(([d,l,y])=>{b+=`<line x1="${x(d)}" x2="${x(d)}" y1="${y+4}" y2="${h-26}" stroke="var(--faint)" stroke-dasharray="4 4"/><text x="${x(d)+5}" y="${y}">${md(d)} ${l}</text>`});
  r.rows.forEach((m,i)=>{const y=82+i*42;b+=`<text x="186" y="${y+15}" text-anchor="end">${esc(m.s.name)}</text>`;if(!m.arrival){b+=`<text class="mut" x="205" y="${y+15}">补货周期待补</text>`;return}
    if(m.gap>0)b+=`<rect x="${x(r.start)}" y="${y-4}" width="${x(m.arrival)-x(r.start)}" height="30" fill="var(--bad-soft)"/>`;
    let cur=r.decision;for(const [days,color] of [[m.production,'--bad'],[m.transport,'--warn'],[r.lastMile,'--good']]){const nx=addDays(cur,days);b+=`<rect x="${x(cur)}" y="${y+2}" width="${Math.max(0,x(nx)-x(cur))}" height="18" fill="var(${color})"/>`;cur=nx}
    b+=`<text x="${x(m.arrival)+6}" y="${y+15}">${md(m.arrival)}${m.gap>0?` 缺 ${m.gap} 天`:''}</text>`;
  });
  return `<p class="mp-legend"><span><i style="background:var(--bad)"></i>补货生产</span><span><i style="background:var(--warn)"></i>备仓运输</span><span><i style="background:var(--good)"></i>配送到店</span><span><i style="background:var(--bad-soft)"></i>断货缺口</span></p>`+svgBox('补货到店时间线',h,b);
}
function renderRisk(r){
  $$('[data-plan]').forEach(el=>{if(document.activeElement!==el)el.value=M.plan[el.dataset.plan]??''});
  $('#planLock').checked=M.plan.lockAll==='1';
  $('#planCuts').placeholder=`自动：${matAutoCuts(r.T.N).join(',')||'不分'}`;
  $('#planCutsHint').textContent=`${r.T.N} 天分 ${r.batches.length} 批：${r.batches.map(b=>`D${b.from}–${b.to}`).join('、')}${r.batchDropped?`（超过 ${r.T.N} 天的切点没用）`:''}`;
  $('#planDecision').placeholder=r.launch?`默认 ${md(addDays(r.launch,4))}（第 5 天）`:'默认上线第 5 天';
  if(!r.rows.length){$('#riskBox').innerHTML='';return}
  const lines=[];
  if(!r.launch)lines.push('项目还没填上线日期，点项目条的「编辑」补上，才能算下单日期。');
  else{
    if(r.firstLatest){const d=diffDays(r.firstLatest,r.today);lines.push(`首批最晚 <b>${md(r.firstLatest)}</b> 下单${d<0?`，<span class="risk">已经过了 ${-d} 天</span>`:`，还有 ${d} 天`}（${esc(r.firstNames.join('、'))}）。`)}
    else lines.push('首批下单日：规格表补上生产周期和备仓送货周期就能算。');
    r.batches.slice(1).forEach(b=>{if(b.latest){const d=diffDays(b.latest,r.today);lines.push(`第 ${b.k} 批（D${b.from}–D${b.to}）最晚 <b>${md(b.latest)}</b> 下单${d<0?`，<span class="risk">已经过了 ${-d} 天</span>`:''}${r.lockAll?'（已经跟首批一起生产，只算配送）':''}（${esc(b.names.join('、'))}）。`)}});
    if(r.maxGap>0)lines.push(`首批管到第 ${r.coverage} 天，${md(r.end)} 用完；等到 ${md(r.decision)} 看了上线数据再下第二批的话，最长缺 <b>${r.maxGap} 天</b>。`);
    else if(r.maxGap===0)lines.push(`首批管到第 ${r.coverage} 天，${md(r.decision)} 看了上线数据再下第二批也能接上。`);
    else lines.push('第二批：补齐补货周期和备仓送货周期后判断会不会断货。');
    const long=r.rows.filter(x=>x.latest&&x.latest<r.launch&&x.gap>0).map(x=>x.s.name);
    if(long.length)lines.push(`${esc(long.join('、'))} 补货周期长，来不及等上线数据，第二批要在上线前按预测下。`);
    if(r.bottleneckDays!=null&&Math.abs(Math.floor(r.bottleneckDays)-r.coverage)>=1){const d=Math.max(1,Math.floor(r.bottleneckDays));lines.push(`按已定首批和目标速度，大约能撑到第 ${d} 天。${d<r.T.N?`<button class="btn sm" type="button" data-cover="${d}">首批就管到第 ${d} 天</button>`:''}`)}
  }
  const bad=r.maxGap>0||r.rows.some(x=>x.firstLate);
  const over=x=>[x.moqFirst!=null?`起订 ${matNum(x.moqFirst)}${x.moqFirstOver?'<span class="risk">（比首批多）</span>':''}`:'',x.minShip!=null?`起送 ${matNum(x.minShip)}${x.minShipOver?'<span class="risk">（比首批多）</span>':''}`:''].filter(Boolean).join('<br>')||'—';
  const rows=r.rows.map(x=>`<tr><td>${esc(x.s.name)}</td>
    <td class="r num">${x.firstLead==null?'待补':x.firstLead+' 天'}<small>${x.firstProd!=null&&x.transport!=null?`生产 ${x.firstProd} + 备仓 ${x.transport} + 配送 ${r.lastMile}`:''}</small></td>
    <td class="num ${x.firstLate?'risk':''}">${x.firstLatest||'—'}${x.firstLate?' 已过':''}</td>
    <td class="r num">${over(x)}<small>${x.firstIncoming!=null&&(x.moqFirst!=null||x.minShip!=null)?`首批约 ${matNum(x.firstIncoming)} 来货箱`:''}</small></td>
    <td class="num">${x.arrival||'—'}<small>${x.lead!=null?`补货 ${x.production} + 备仓 ${x.transport} + 配送 ${r.lastMile}`:''}</small></td>
    <td class="r ${x.gap>0?'risk':''}">${x.gap==null?'—':x.gap>0?'缺 '+x.gap+' 天':'不缺'}</td>
    <td class="num ${x.late?'risk':''}">${x.latest||'—'}${x.late?' 已过':''}</td>
    <td class="r num">${x.moq==null?'—':matNum(x.moq)+' 来货箱'}<small>${x.moqRatio!=null?`<span class="${x.moqRatio>1?'risk':''}">= ${matNum(x.moqSales,1)} 销售箱，首批的 ${pct(x.moqRatio)}</span>`:''}</small></td></tr>`).join('');
  const detail=r.rows.map(x=>`<tr><td>${esc(x.s.name)}</td><td>${x.details.map(d=>`${esc(d.product)} ${d.amount}${esc(d.unit)} × ${matNum(d.cups)} 杯`).join('<br>')||'—'}</td><td class="r num">${x.daily==null?'—':matSmall(x.daily,x.pack.unit)}</td><td class="r num">${x.packDays==null?'—':fmt1(x.packDays)+' 天'}</td><td class="${x.shelfRisk?'risk':''}">${x.shelf==null?'—':x.shelf+' 天'}${x.shelfRisk?'，一箱用不完':''}</td></tr>`).join('');
  $('#riskBox').innerHTML=`<div class="conclusion${bad?' bad':''}">${lines.map(l=>`<p style="margin:2px 0">${l}</p>`).join('')}</div>
    <div class="scroll stk" tabindex="0" role="region" aria-label="下单时间表"><table><thead><tr><th rowspan="2">原料</th><th colspan="3" class="grp-h">首批</th><th colspan="4" class="grp-h">第二批（补货）</th></tr><tr><th class="r">下单到到店</th><th>最晚下单</th><th class="r">起订 / 起送（来货箱）</th><th>到店</th><th class="r">缺口</th><th>不断货的最晚下单</th><th class="r">补货起订量</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${timeline(r)}
    <details class="fold"><summary>每种原料的用量和保质期</summary><div class="scroll"><table><thead><tr><th>原料</th><th>用在哪些饮品</th><th class="r">单店每天用量</th><th class="r">一销售箱用几天</th><th>保质期</th></tr></thead><tbody>${detail}</tbody></table></div><p class="sub">需求含应产率和损耗；起订量、起送量只和首批比，不强行凑整批；日期按北京时间 ${r.today} 判断。</p></details>`;
}
function renderMatResults(){
  const T=matTarget(),mix=matMix(T),v=matValidate();
  M.plan=mpSanitizePlan(M.plan);
  const r=matReport(T,mix,v.specs,v.recipes,M.plan,todayCN());
  const errs=[...v.errors.map(t=>[t,'bad']),...mix.errors.filter(()=>M.recipe.length).map(t=>[t,'bad']),...r.errors.map(t=>[t,'bad']),...T.notes.map(t=>[t])];
  if(M.example)errs.push(['现在是示例配方，换成本项目研发确认的配方再用。']);
  renderMatTarget(T);if(!$('#matMix').contains(document.activeElement))renderMatMix(T,mix,r);renderBoard(r,[...new Map(errs.map(e=>[e[0],e])).values()]);renderRisk(r);
  $('#matCopy').disabled=r.cups==null||!r.rows.length;
  matLast=r;return r;
}
function renderMaterials(){renderMatEditors();renderMatResults()}
function matCopyText(r){
  const rows=[['项目',S.name||'未命名项目'],['档位',r.target?.label||'','杯数',r.cups==null?'':Math.round(r.cups),'天数',r.T.N],['上线',r.launch||'','首批最晚下单',r.firstLatest||'','补货决策日',r.decision||'','首批管到第几天',r.coverage,'首批用完',r.end||''],...r.batches.map(b=>[`第 ${b.k} 批`,`D${b.from}–D${b.to}`,'杯数',b.cups==null?'':Math.round(b.cups),'每店杯数',b.perStore==null?'':Math.round(b.perStore),'最晚下单',b.latest||'']),[],
    ['原料','单杯用量','一份出杯','一销售箱出杯','组成箱数','一套全家桶出杯','全家桶单店能卖（天）','按目标要用（N 天）','首批要用','建议首批销售箱','依据','已定首批','全家桶预留','单链','能撑杯数','首批最晚下单','起订量','起送量','补货到店','缺口天数','补货最晚下单','补货起订量','待补']];
  const n=(v,d=0)=>v==null?'':+v.toFixed(d);
  for(const x of r.rows)rows.push([x.s.name,x.netUsing==null?'':n(x.netUsing,2)+x.pack.unit,n(x.cupsPerPack,1),n(x.cupsPerSell),x.kit,n(x.cupsPerKit),n(x.kitDays,1),x.demand==null?'':matAmount(x.demand,x.pack.unit),x.firstDemand==null?'':matAmount(x.firstDemand,x.pack.unit),x.recommend,x.reason,x.stock,x.reserved,x.single,n(x.capacity),x.firstLatest,x.moqFirst,x.minShip,x.arrival,x.gap,x.latest,x.moq,x.notes.join('；')]);
  rows.push(['口径','需求 = 杯数 × 占比 × 单杯净用量 ÷ 应产率 × (1+损耗)；一份出杯 = 最小规格 × 应产率 ÷ 用到它的饮品平均单杯用量；首批最晚下单 = 上线日 − 生产 − 备仓 − 配送；后面每批最晚下单 = 该批第一天 − 补货周期 − 备仓 − 配送；起订量只做比较']);
  return rows.map(row=>row.map(v=>String(v??'').replace(/[\t\r\n]/g,' ')).join('\t')).join('\n');
}

/* ---------- 事件 ---------- */
const matTab=$('#tab-materials');
matTab.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.days){M.N=b.dataset.days==='follow'||+b.dataset.days===S.N?null:+b.dataset.days;renderMatResults()}
  else if(b.dataset.tier){M.tier=+b.dataset.tier;renderMatResults();if(M.tier===4&&M.customCups==null)$('#matCustom').focus()}
  else if(b.dataset.sub){matSub=b.dataset.sub;renderMatEditors();if(matSub==='mix')renderMatResults()}
  else if(b.dataset.mix){
    if(b.dataset.mix==='manual'&&!Object.keys(M.manual).length){const mix=matMix(matTarget()),n=mix.products.length;let tot=0;mix.products.forEach((p,i)=>{const v=i===n-1?+(100-tot).toFixed(4):+(((mix.errors.length?1/n:mix.shares[p])||0)*100).toFixed(4);M.manual[p]=String(v);tot+=v})}
    M.mix=b.dataset.mix;renderMatResults();
  }
  else if(b.dataset.matAdd){const kind=b.dataset.matAdd,fields=kind==='recipe'?MAT_RECIPE_FIELDS:MAT_SPEC_FIELDS;M[kind==='recipe'?'recipe':'specs'].push(Object.fromEntries(fields.map(([k])=>[k,k==='yield'?'100':k==='loss'?'0':k==='unit'?'g':''])));renderMaterials();const t=$(kind==='recipe'?'#matRecipes':'#matSpecs');t.querySelector('tbody tr:last-child input')?.focus()}
  else if(b.dataset.del){M[b.dataset.del==='recipe'?'recipe':'specs'].splice(+b.dataset.row,1);renderMaterials()}
  else if(b.dataset.matTemplate){closeMenus();const kind=b.dataset.matTemplate,fields=kind==='recipe'?MAT_RECIPE_FIELDS:MAT_SPEC_FIELDS;download(new Blob([matCSV([fields.map(([,t])=>t)])],{type:'text/csv;charset=utf-8'}),kind==='recipe'?'配方模板.csv':'原料规格模板.csv');matStatus('模板已下载；百分数填 60 表示 60%，规格写成 250ml/瓶。')}
  else if(b.dataset.go)showTab(b.dataset.go);
  else if(b.dataset.clearNotice){matNotice=[];renderMatNotice()}
  else if(b.dataset.cover){const d=+b.dataset.cover,rest=matBatchEnds(M.plan.cuts,M.N??S.N).ends.filter(x=>x>d&&x<(M.N??S.N));M.plan.cuts=[d,...rest].join(',');renderMatResults()}
  else if(b.dataset.density){const sp=M.specs[+b.dataset.density];if(sp){sp.density='1';renderMaterials();matStatus(`${sp.name} 按 1g = 1ml 算了，规格表里密度填的是 1。`)}}
});
matTab.addEventListener('input',e=>{
  const el=e.target;
  const row=el.closest('[data-kind]');
  if(row&&el.dataset.f){M[row.dataset.kind==='recipe'?'recipe':'specs'][+row.dataset.row][el.dataset.f]=el.value;return}
  if(el.dataset.stock){const s=M.specs[+el.dataset.stock];if(s)s[el.dataset.f]=el.value;return}
  if(el.dataset.share){M.manual[el.dataset.share]=el.value;return}
  if(el.dataset.plan){M.plan[el.dataset.plan]=el.value;return}
  if(el.id==='matCustom'){M.customCups=el.value===''?null:Number.isFinite(+el.value)&&+el.value>=0?+el.value:null;renderMatResults()}
});
matTab.addEventListener('change',e=>{
  const el=e.target,row=el.closest('[data-kind]');
  if(row&&el.dataset.f){M[row.dataset.kind==='recipe'?'recipe':'specs'][+row.dataset.row][el.dataset.f]=el.value;renderMatResults();return}
  if(el.dataset.stock||el.dataset.share){setTimeout(renderMatResults,0);return}
  if(el.id==='planLock'){M.plan.lockAll=el.checked?'1':'';renderMatResults();return}
  if(el.dataset.plan){if(el.dataset.plan==='decision'){const d=normDate(el.value);M.plan.decision=d||el.value}renderMatResults();return}
  if(el.dataset.map!==undefined){if(el.value)M.mapping[el.dataset.map]=el.value;else delete M.mapping[el.dataset.map];renderMatResults();return}
  if(el.id==='matN'){const n=+el.value;if(!Number.isInteger(n)||n<1||n>90){matStatus('天数要是 1–90 的整数');el.value=M.N??S.N;return}M.N=n===S.N?null:n;renderMatResults();return}
  if(el.id==='matBenchSource'){M.bench=el.value;M.mapping={};renderMatResults();return}
  if(el.id==='matFile'){closeMenus();matUpload(el.files[0]);el.value=''}
});
// 一个文件里可能有配方表、规格表或两张都有（研发表 + 供应链表放在同一个 sheet）。都试一遍，认出哪张导哪张。
async function matUpload(file){
  if(!file)return;const project=PROJ.activeId;
  try{
    if(file.size>10*1024*1024)throw Error('文件超过 10 MB。');
    let sheets;
    if(/\.csv$/i.test(file.name))sheets=[matReadCSV(await file.text())];
    else if(/\.xlsx$/i.test(file.name)){
      if(typeof XLSX==='undefined')throw Error('Excel 组件没加载出来，刷新一下，或者另存为 CSV 再导入。');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});
      sheets=wb.SheetNames.map(n=>XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:''}));
    }else throw Error('只支持 .xlsx 和 .csv。');
    let recipe=null,specs=null;const fails=[];
    for(const rows of sheets){
      if(!recipe)try{recipe=matImportRows(rows,'recipe')}catch(e){fails.push(e.message)}
      if(!specs)try{specs=matImportRows(rows,'spec')}catch(e){fails.push(e.message)}
    }
    if(!recipe&&!specs)throw Error(fails.find(m=>!/没找到/.test(m))||'没认出配方表或规格表：配方表要有「饮品名称」「原料名称」，规格表要有「原料名称」「最小规格」。');
    if(PROJ.activeId!==project)throw Error('读取时切换了项目，没导入。');
    const done=[],warn=[];
    if(specs){M.specs=specs;M.importedKinds.spec=true;done.push(`${specs.length} 种原料规格`);warn.push(...specs.warnings)}
    if(recipe){M.recipe=recipe;M.importedKinds.recipe=true;done.push(`${recipe.length} 行配方`);warn.push(...recipe.warnings);
      if(recipe.supply.length){const m=matMergeSupply(M.specs,recipe.supply);if(m.filled||m.added)done.push(`配方表里的供应链周期补进规格 ${m.filled} 格${m.added?`，新建 ${m.added} 种原料`:''}`)}}
    if(M.importedKinds.recipe&&M.importedKinds.spec)M.example=false;
    matSub=recipe?'recipe':'spec';renderMaterials();projSchedule();
    matNotice=warn;renderMatNotice();
    matStatus(`已导入：${done.join('，')}。`);
  }catch(e){matStatus('导入失败：'+e.message+' 原表没动。')}
}
let matNotice=[];
function renderMatNotice(){$('#matNotice').innerHTML=matNotice.length?`<div class="note"><b>导入时注意到：</b><ul style="margin:4px 0 0;padding-left:18px">${matNotice.map(w=>`<li>${esc(w)}</li>`).join('')}</ul> <button class="btn sm ghost" type="button" data-clear-notice="1">知道了</button></div>`:''}
function matLoadExample(data,extra,message){
  closeMenus();
  if((M.recipe.length||M.specs.length)&&!M.example&&!confirm('载入示例会替换这个项目现在的配方和规格，继续？'))return;
  Object.assign(M,data,{example:true,importedKinds:{},mapping:{},manual:{},tier:0},extra);matSub='recipe';renderMaterials();projSchedule();matStatus(message);
}
['#stockBox','#matMix'].forEach(id=>$(id).addEventListener('focusout',e=>{if(!e.currentTarget.contains(e.relatedTarget))setTimeout(renderMatResults,0)}));
$('#matExample').onclick=()=>{const p=DATA.find(x=>x.name==='魔兽联名上新项目'),id=p?p.id+'::':'';matLoadExample(matExampleData(),{exampleName:'warcraft',mix:'sku',bench:'example',mapping:p?{'香柚抹茶奶｜冷':id+'柚见浓抹奶（不含柠）','热香柚抹茶奶｜热':id+'热柚见浓抹奶（不含柠）'}:{}},'已载入魔兽抹茶三杯（研发配方 + 供应链确定版），结构按魔兽实际单品杯量。')};
$('#matOrangeExample').onclick=()=>matLoadExample(matOrangeData(),{exampleName:'orange',mix:'equal',bench:'selected'},'已载入橙子罐头示例（只有一种原料）。');
$('#matCopy').onclick=()=>{if(matLast)copy(matCopyText(matLast),'备货看板')};
$('#toMaterials').onclick=()=>{M.N=null;showTab('materials');matStatus(`按「${S.name||'未命名项目'}」的 ${S.N} 天目标算。`);projSchedule()};
