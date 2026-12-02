/* ===== app.js：目标页、项目条、曲线图 ===== */
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
let chartView='cum';
const chartColors=new Map();
function toast(msg){$$('.toast').forEach(t=>t.remove());const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=msg;document.body.appendChild(t);setTimeout(()=>{t.classList.add('leaving');setTimeout(()=>t.remove(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:150)},2600)}
async function copy(text,label){
  try{await navigator.clipboard.writeText(text);toast(label+'已复制')}
  catch(e){const ta=document.createElement('textarea');ta.value=text;ta.style.cssText='position:fixed;opacity:0';document.body.appendChild(ta);ta.select();let ok=false;try{ok=document.execCommand('copy')}catch(_){}ta.remove();toast(ok?label+'已复制':'浏览器不让复制，换个浏览器试试')}
}
const projLevelOK=l=>['S','A','B'].includes(l);

/* ---------- 项目条 ---------- */
function launchText(iso){
  const d=parseDate(iso);if(!d)return {date:'上线日期未定',count:''};
  const n=diffDays(iso,todayCN());
  return {date:`${d.getUTCMonth()+1}月${d.getUTCDate()}日 ${weekOf(iso)}上线`,count:n>0?`还有 ${n} 天`:n===0?'今天上线':`已上线第 ${1-n} 天`};
}
function renderStrip(){
  const on=!!projActive();$('#strip').hidden=!on||!$('#home').hidden;if(!on)return;
  const lv=$('#stripLv');lv.textContent=projLevelOK(S.level)?S.level:'未分级';lv.className='strip-lv'+(projLevelOK(S.level)?'':' x');
  $('#stripName').textContent=S.name.trim()||'未命名项目';
  $('#stripTag').textContent=S.tag;
  const t=launchText(S.launch);$('#stripDate').textContent=t.date;$('#stripCount').textContent=t.count;$('#stripCount').hidden=!t.count;
}

/* ---------- 对标列表与推荐 ---------- */
function recOpts(){return {date:normDate(S.launch)||todayCN(),N:S.N,level:projLevelOK(S.level)?S.level:'',tag:S.tag,count:3,back:S.back}}
function applyRecommendations(silent){
  const rec=recommendations(DATA,recOpts());if(!rec.length)return 0;
  S.sel=new Set(rec.map(x=>x.p.id));S.weights={};
  if(!silent){renderAll();toast(`已换成推荐的 ${rec.length} 个对标`)}
  return rec.length;
}
function renderRec(){
  const o=recOpts(),rec=recommendations(DATA,o),box=$('#recBox');
  if(!rec.length){box.innerHTML='';return}
  const same=rec.length===S.sel.size&&rec.every(x=>S.sel.has(x.p.id));
  const month=+o.date.slice(5,7);
  box.innerHTML=`<div class="rec"><div class="rec-h"><span>按 <b>${o.level?o.level+' 级':'不限级别'}、${esc(o.tag)}、${month} 月</b>推荐${o.level?'':'（项目还没定级别，点上面「编辑」补上）'}</span><button class="btn sm${same?'':' pri'}" id="useRec" type="button" ${same?'disabled':''}>${same?'正在用':'用这 '+rec.length+' 个'}</button></div><ol>${rec.map(x=>`<li><span class="lv ${lvCls(x.p.level)}">${esc(lvText(x.p.level))}</span><span class="rn">${esc(x.p.name)}</span><span class="num rg">${fmtW(actualCum(x.p,o.N).v)}</span><span class="why">${x.reasons.map(r=>`<em${/偏/.test(r)?' class="w"':''}>${esc(r)}</em>`).join('')}</span></li>`).join('')}</ol></div>`;
  $('#useRec').onclick=()=>applyRecommendations(false);
}
function renderFilters(){
  const opt=(id,all,vals,cur)=>{$(id).innerHTML=`<option value="">${all}</option>`+vals.map(v=>`<option ${v===cur?'selected':''}>${esc(v)}</option>`).join('')};
  opt('#fLevel','级别',LEVELS,S.fLevel);opt('#fTag','类型',TAGS,S.fTag);opt('#fYear','年份',[...new Set(DATA.map(p=>p.year))].sort().reverse(),S.fYear);
}
function renderList(){
  const q=S.search.trim();
  // 选中的一直显示、排在前面，搜索和筛选不会把它藏起来
  const vis=DATA.filter(p=>S.sel.has(p.id)||(!S.fLevel||p.level===S.fLevel)&&(!S.fTag||p.tag===S.fTag)&&(!S.fYear||p.year===S.fYear)&&(!q||p.name.includes(q)));
  vis.sort((a,b)=>(S.sel.has(b.id)-S.sel.has(a.id))||b.launch.localeCompare(a.launch));
  $('#blist').innerHTML=vis.length?vis.map(p=>{
    const dis=p.id===S.back,on=S.sel.has(p.id)&&!dis,a=actualCum(p,S.N);
    const real=p.launch_real||p.launch;
    return `<label class="bi${on?' on':''}${dis?' dis':''}"${dis?' title="正在当回测对照"':''}>
      <input type="checkbox" data-id="${esc(p.id)}" ${on?'checked':''} ${dis?'disabled':''}>
      <span class="nm">${esc(p.name)}</span>
      <span class="v num">${fmtW(a.v)}${a.ext?'<span class="est">外推</span>':''}</span>
      <span class="meta"><span class="lv ${lvCls(p.level)}">${esc(lvText(p.level))}</span><span>${dateCN(real)} ${weekOf(real)}</span><span class="tg">${esc(p.tag)}</span>${p.flags&&p.flags.length?`<span class="fl" title="${esc(p.flags.join('；'))}">有备注</span>`:''}</span>
    </label>`}).join(''):'<p class="empty">没有符合的项目</p>';
  const n=[...S.sel].filter(id=>id!==S.back&&DATA.some(p=>p.id===id)).length;
  $('#selCount').textContent=n?`已选 ${n} 个`:'还没选';
  $('#hintN').textContent=S.N;
}
$('#blist').addEventListener('change',e=>{const c=e.target;if(!c.dataset.id)return;c.checked?S.sel.add(c.dataset.id):S.sel.delete(c.dataset.id);renderAll()});
$('#bSearch').addEventListener('input',e=>{S.search=e.target.value;renderList()});
[['#fLevel','fLevel'],['#fTag','fTag'],['#fYear','fYear']].forEach(([id,k])=>$(id).addEventListener('change',e=>{S[k]=e.target.value;renderList()}));

/* ---------- 参数 ---------- */
function renderInputs(){
  const v=x=>Number.isFinite(x)?x:'';
  $('#pN').value=v(S.N);
  $$('#periodPicker [data-n]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===S.N));
  $('#pStores').value=v(S.stores);$('#pRate').value=v(S.rate);$('#pAdj').value=v(S.adj);$('#pPrice').value=Number.isFinite(S.price)?S.price:'';
  S.method=normMethod(S.method);const sku=S.method==='sku';
  $('#pScale').checked=S.scale;$('#pScaleWrap').hidden=sku;
  $('#pPrice').closest('label').hidden=sku;$('#prodCard').hidden=!sku;$('#pFullSellWrap').hidden=!sku;$('#pFullSell').checked=S.fullSell!==false;
  const hasLaunch=!!normDate(S.launch);$('#pWeekday').checked=S.weekdayAdj!==false&&hasLaunch;$('#pWeekday').disabled=!hasLaunch;
  $('#pWeekdayHint').textContent=hasLaunch?(S.method==='curve'?'（曲线法不挪）':`（${weekOf(S.launch)}首发，${weekdayBasis(S.N)}）`):'（先定上线日）';
  $('#pAdjustReason').value=S.adjustReason;$('#pSubmitted').value=S.submitted??'';$('#pSubmissionReason').value=S.submissionReason;
  $$('#method [data-m]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===S.method));
  $('#pBack').innerHTML='<option value="">不对照</option>'+DATA.map(p=>`<option value="${esc(p.id)}" ${p.id===S.back?'selected':''}>${esc(p.name)}（${dateCN(p.launch_real||p.launch)}）</option>`).join('');
}
for(const [id,key] of [['pStores','stores'],['pRate','rate'],['pAdj','adj']])$('#'+id).addEventListener('input',e=>{S[key]=e.target.value===''?NaN:+e.target.value;renderAll(false)});
$('#pPrice').addEventListener('input',e=>{S.price=e.target.validity.badInput?NaN:e.target.value===''?null:+e.target.value;renderAll(false)});
$('#pScale').addEventListener('change',e=>{S.scale=e.target.checked;renderAll()});
$('#pWeekday').addEventListener('change',e=>{S.weekdayAdj=e.target.checked;renderAll()});
$('#pFullSell').addEventListener('change',e=>{S.fullSell=e.target.checked;renderAll()});
$('#pBack').addEventListener('change',e=>{S.back=e.target.value;S.sel.delete(S.back);renderAll()});
$('#method').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(!b)return;S.method=normMethod(b.dataset.m);if(S.method==='sku'&&!S.products.length)prodFromSel(false);renderAll()});

/* ---------- 本次产品（按单品） ---------- */
function skuOptions(cur){
  const projs=DATA.filter(p=>(p.skuCups||[]).length).sort((a,b)=>(S.sel.has(b.id)-S.sel.has(a.id))||b.launch.localeCompare(a.launch));
  return `<option value="">选参考单品</option>`+projs.map(p=>`<optgroup label="${esc(p.name)}（${dateCN(p.launch)}${S.sel.has(p.id)?' · 已勾选':''}）">${p.skuCups.map(s=>{const k=skuKey(p,s);return `<option value="${esc(k)}" ${k===cur?'selected':''}>${esc(s.name)}${s.cup&&s.cup!=='常规'?' · '+esc(s.cup):''}${s.scope&&s.scope!=='全国'?' · '+esc(s.scope):''}${s.delistDay?` · 第 ${s.delistDay} 天下架`:''}</option>`}).join('')}</optgroup>`).join('');
}
function prodFromSel(silent){
  const have=new Set(S.products.map(x=>x.ref)),from=new Set();let n=0;
  DATA.filter(p=>S.sel.has(p.id)&&p.id!==S.back).forEach(p=>(p.skuCups||[]).forEach(s=>{
    const k=skuKey(p,s);if(have.has(k)||(s.cup&&s.cup!=='常规'))return;
    S.products.push({name:s.name,ref:k,price:null,anchor:skuDefaultAnchor(p,s)});have.add(k);from.add(p.id);n++;
  }));
  if(!silent)toast(n?`带入了 ${n} 个单品${from.size>1?`，来自 ${from.size} 个对标，本次没有的删掉，不然会加在一起`:''}，霸王杯这类杯型没带`:S.sel.size?'勾选的对标里没有新的单品可带':'先在上面勾选对标');
  return n;
}
function renderProducts(R){
  if(S.method!=='sku')return;
  const items=new Map((R.items||[]).map(it=>[it.prod,it]));
  $('#prodCount').textContent=S.products.length?`${S.products.length} 个`:'';
  $('#prodList').innerHTML=S.products.length?S.products.map((x,i)=>{
    const ref=skuFind(x.ref),it=items.get(x),sib=ref?ref.p.skuCups.filter(s=>s!==ref.s):[];
    const flagged=ref&&(ref.s.delistDay||skuMarks(ref.p,ref.s).length);
    const info=!x.ref?'<small class="w">还没选参考单品</small>':!ref?'<small class="w">参考单品在对标库里找不到了</small>':it&&R.N?`<small>${R.N} 天${mainCaliber()} <b class="num">${fmtI(it.cumA[R.N-1]*R.adj)}</b> 杯${Math.abs(it.cumF[R.N-1]-it.cumA[R.N-1])>1?`，${refCaliber()} ${fmtI(it.cumF[R.N-1]*R.adj)} 杯`:''}${it.notes.length?'<br>'+it.notes.map(esc).join('<br>'):''}</small>`:'';
    return `<div class="prod">
      <div class="pn wide"><input class="inp" data-f="name" data-i="${i}" value="${esc(x.name)}" maxlength="40" aria-label="产品名"><button class="x" type="button" data-del="${i}" aria-label="删掉 ${esc(x.name)}" title="删掉">×</button></div>
      <select class="inp wide" data-f="ref" data-i="${i}" aria-label="${esc(x.name)} 参考单品">${skuOptions(x.ref)}</select>
      ${ref&&sib.length?`<div class="wide merge">${(x.extra||[]).map((k,j)=>{const f=skuFind(k);return `<span class="chip">＋ ${esc(f?f.s.name:'找不到了')}<button type="button" class="x" data-xdel="${i}:${j}" aria-label="不合并 ${esc(f?f.s.name:'')}">×</button></span>`}).join('')}<select class="inp" data-f="extraAdd" data-i="${i}" aria-label="${esc(x.name)} 合并单品"><option value="">＋ 合并同项目的单品（如冷热算一款）</option>${sib.filter(s=>!(x.extra||[]).includes(skuKey(ref.p,s))).map(s=>`<option value="${esc(skuKey(ref.p,s))}">${esc(s.name)}</option>`).join('')}</select></div>`:''}
      <select class="inp" data-f="anchor" data-i="${i}" aria-label="${esc(x.name)} 延售参照" ${sib.length?'':'disabled'}><option value="">${flagged?'延售参照：不用':'延售参照（下架/断货时用）'}</option>${sib.map(s=>{const k=skuKey(ref.p,s);return `<option value="${esc(k)}" ${k===x.anchor?'selected':''}>参照 ${esc(s.name)}</option>`}).join('')}</select>
      <span class="unit-in"><input class="inp num" type="number" min="0.01" step="any" data-f="price" data-i="${i}" value="${x.price??''}" placeholder="${ref?fmt2(skuPrice(ref.s)):'杯均价'}" aria-label="${esc(x.name)} 杯均价" title="留空用参考单品的历史杯均价"><i>元</i></span>
      <div class="wide">${info}</div></div>`}).join(''):'<p class="sub" style="margin:0">还没有产品。先在上面勾选对标，再点「按勾选的对标带入单品」；或者一个个加。</p>';
}
$('#prodList').addEventListener('change',e=>{
  const el=e.target,i=+el.dataset.i,f=el.dataset.f,x=S.products[i];if(!x||!f)return;
  if(f==='price'){const v=el.value===''?null:+el.value;if(v!=null&&!(v>0)){toast('杯均价要大于 0');renderAll();return}x.price=v}
  else if(f==='name'){x.name=el.value.trim()||x.name}
  else if(f==='extraAdd'){if(el.value)x.extra=[...(x.extra||[]),el.value]}
  else if(f==='ref'){const old=skuFind(x.ref);x.ref=el.value;x.price=null;x.extra=[];const r=skuFind(x.ref);x.anchor=r?skuDefaultAnchor(r.p,r.s):'';if(r&&(!x.name||(old&&x.name===old.s.name)||/^产品\d+$/.test(x.name)))x.name=r.s.name}
  else x[f]=el.value;
  renderAll(false);
});
$('#prodList').addEventListener('click',e=>{const xb=e.target.closest('[data-xdel]');if(xb){const [i,j]=xb.dataset.xdel.split(':').map(Number);S.products[i]?.extra?.splice(j,1);renderAll(false);return}
  const b=e.target.closest('[data-del]');if(!b)return;S.products.splice(+b.dataset.del,1);renderAll(false)});
$('#prodAdd').onclick=()=>{S.products.push({name:`产品${S.products.length+1}`,ref:'',price:null,anchor:''});renderAll(false)};
$('#prodFromSel').onclick=()=>{prodFromSel(false);renderAll(false)};
$('#pAdjustReason').addEventListener('input',e=>{S.adjustReason=e.target.value;renderResult(compute(),true)});
$('#pSubmissionReason').addEventListener('input',e=>{S.submissionReason=e.target.value;renderResult(compute(),true)});
$('#pSubmitted').addEventListener('input',e=>{S.submitted=e.target.validity.badInput?NaN:e.target.value===''?null:+e.target.value;renderResult(compute())});
$('#roundTarget').onclick=()=>{const R=compute();if(R.modelTarget==null)return;S.submitted=Math.max(10000,Math.round(R.modelTarget/10000)*10000);S.submissionReason='模型值按万元取整。';renderAll()};
$('#useModel').onclick=()=>{S.submitted=null;S.submissionReason='';renderAll()};

function renderBenchSettings(R){
  const box=$('#benchSettings');
  if(R.method==='sku'){box.innerHTML='<p class="sub" style="margin:0">按单品时不用权重，每个产品的杯均价在「本次产品」里改。</p>';return}
  if(!R.rows||!R.rows.length){box.innerHTML='<p class="sub" style="margin:0">选了对标后可以在这里调权重、历史杯均价和对标期门店数。</p>';return}
  box.innerHTML=`<div class="bset h"><span>对标</span><span>权重</span><span>杯均价</span><span>门店</span></div>`+R.rows.map(r=>`<div class="bset"><span title="${esc(r.p.name)}">${esc(r.p.name)}</span>
    <input class="inp num" type="number" min="0.01" step="any" value="${r.weight}" data-weight="${esc(r.p.id)}" aria-label="${esc(r.p.name)} 权重" title="占 ${(r.share*100).toFixed(1)}%">
    <input class="inp num" type="number" min="0.01" step="any" value="${S.benchPrices[r.p.id]??''}" placeholder="${r.benchPrice}${r.priceEstimated?'估':''}" data-bprice="${esc(r.p.id)}" aria-label="${esc(r.p.name)} 历史杯均价">
    <input class="inp num" type="number" min="1" step="1" value="${r.p.store??''}" placeholder="未填" data-store="${esc(r.p.id)}" aria-label="${esc(r.p.name)} 对标期门店数" title="${esc(r.p.storeEdited?'已手动修改':r.p.storeNote||'')}"></div>`).join('')+
    `<p class="sub" style="margin:8px 0 0">权重是相对份数，默认各 1 份。门店数改了会存进对标库。</p>`;
}
$('#benchSettings').addEventListener('change',e=>{
  const el=e.target,id=el.dataset.weight||el.dataset.bprice||el.dataset.store;if(!id)return;
  const value=+el.value,empty=el.value==='';
  if(!empty&&(!Number.isFinite(value)||value<=0)){toast('要填大于 0 的数');renderAll();return}
  if(el.dataset.store){const o=store.overrides[id]||{};if(empty)delete o.store;else o.store=Math.round(value);store.overrides[id]=o;save();reload();return}
  const map=el.dataset.weight?S.weights:S.benchPrices;if(empty)delete map[id];else map[id]=value;renderAll();
});

/* ---------- 结果 ---------- */
function warnChips(R,notes){
  if(R.method==='sku'){
    const tags=blockingIssues(R).map(t=>[t,'bad']),ext=R.items.filter(it=>it.fitFrom!=null&&R.N>=it.fitFrom),ys=R.items.filter(it=>it.parts.some(x=>x.s.delistDay&&R.N>=x.s.delistDay));
    if(fullSellOn()){const s=k=>R.items.reduce((a,it)=>a+it[k].slice(0,R.N).reduce((x,v)=>x+v,0),0),sale=s('sale'),base=s('scl');if(sale>base*.03)tags.push([`在售门店补回 +${pct(sale/base)}，确认停卖原因`]);const big=R.items.flatMap(it=>it.parts||[it]).filter(x=>{const b=x.scl.slice(0,R.N).reduce((a,v)=>a+v,0);return b>0&&x.sale.slice(0,R.N).reduce((a,v)=>a+v,0)>b*.3});if(big.length)tags.push([`${big.map(x=>x.s.name).join('、')} 补回超三成`,'bad'])}
    if(ys.length)tags.push([`${ys.length} 个产品延售`]);if(ext.length)tags.push([`${ext.length} 个含外推`]);
    if(R.items.some(it=>it.parts.some(x=>skuPending(x.p,x.s).length)))tags.push(['有疑似异常日待确认']);
    if(!notes.length)return '';
    return `<div class="warn-line">${tags.map(([t,c])=>`<span class="chip${c?' '+c:''}">${esc(t)}</span>`).join('')}<details><summary>${tags.length?'':'口径说明 · '}${notes.length} 条说明</summary><ul>${notes.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details></div>`;
  }
  const tags=[],ext=R.rows.filter(r=>r.ext),ns=R.rows.filter(r=>r.noStore),pr=R.rows.filter(r=>r.priceEstimated),vals=R.rows.map(r=>r.act),mn=Math.min(...vals),mx=Math.max(...vals);
  blockingIssues(R).forEach(t=>tags.push([t,'bad']));
  if(ext.length)tags.push([`${ext.length} 个对标含外推`]);
  if(R.scaleApplied&&ns.length)tags.push([`${ns.length} 个缺门店数`]);
  if(pr.length)tags.push([`${pr.length} 个杯均价是估的`]);
  if(vals.length>1&&mx>mn*2.5)tags.push([`对标规模差 ${(mx/mn).toFixed(1)} 倍`]);
  if(R.rows.some(r=>r.p.fit.maxErr>.1))tags.push(['有曲线拟合偏差大']);
  if(R.rows.length===1)tags.push(['只有 1 个对标']);
  if(!notes.length)return '';
  return `<div class="warn-line">${tags.map(([t,c])=>`<span class="chip${c?' '+c:''}">${esc(t)}</span>`).join('')}<details><summary>${tags.length?'':'口径说明 · '}${notes.length} 条说明</summary><ul>${notes.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details></div>`;
}
function renderHorizon(R){
  const rows=horizonRows(R),el=$('#horizon');
  if(!rows.length){el.innerHTML='';return}
  const on=r=>r.N===R.N?' on':'';
  el.innerHTML=`<div class="scroll" tabindex="0" role="region" aria-label="不同天数的目标"><table><thead><tr><th>天数</th>${rows.map(r=>`<th class="${on(r)}" data-n="${r.N}" tabindex="0" role="button" aria-pressed="${r.N===R.N}">${r.N} 天${r.ext?'<span class="x">含外推</span>':''}</th>`).join('')}</tr></thead><tbody>
    <tr><td>GMV（万）</td>${rows.map(r=>`<td class="${on(r)}" data-n="${r.N}">${(r.gmv/1e4).toFixed(1)}</td>`).join('')}</tr>
    <tr><td>杯数</td>${rows.map(r=>`<td class="${on(r)}" data-n="${r.N}">${fmtI(r.cups)}</td>`).join('')}</tr>
    <tr><td>每店每天</td>${rows.map(r=>`<td class="${on(r)}" data-n="${r.N}">${r.perStore.toFixed(1)}</td>`).join('')}</tr></tbody></table></div>
    <p class="hz-foot">点列切换天数${S.submitted!==null?' · 其他天数显示模型值':''}</p>`;
}
function changeHorizon(n){
  if(!Number.isInteger(n)||n<1||n>90){toast('天数要是 1–90 的整数');return false}
  if(n===S.N)return true;
  if((S.submitted!==null||S.submissionReason.trim())&&!confirm(`切到 ${n} 天后将使用该周期的模型值，并清空当前 ${S.N} 天的手填提报和理由。切换吗？`))return false;
  S.N=n;S.submitted=null;S.submissionReason='';submitOpen=false;
  renderAll();
  projSchedule();
  return true;
}
for(const id of ['#periodPicker','#horizon'])$(id).addEventListener('click',e=>{
  const c=e.target.closest('[data-n]');
  if(c)changeHorizon(+c.dataset.n);
});
$('#horizon').addEventListener('keydown',e=>{
  const c=e.target.closest('th[data-n]');
  if(!c||!['Enter',' '].includes(e.key))return;
  e.preventDefault();
  if(changeHorizon(+c.dataset.n))$(`#horizon th[data-n="${S.N}"]`)?.focus();
});
$('#pN').addEventListener('change',e=>{
  if(!changeHorizon(+e.target.value))e.target.value=Number.isFinite(S.N)?S.N:'';
});

let submitOpen=false;
function openSubmit(){submitOpen=true;renderResult(compute(),true);$('#pSubmitted').focus()}
$('#hero').addEventListener('click',e=>{if(!e.target.closest('#submitToggle'))return;submitOpen=!submitOpen;renderResult(compute(),true);if(submitOpen)$('#pSubmitted').focus();else $('#submitToggle')?.focus()});
function renderResult(R,light){
  renderStrip();
  if(!light&&typeof renderStory==='function')renderStory(R);
  const clear=()=>{['#horizon','#warnLine','#tgtTbl','#chart','#legend','#proposalPreview'].forEach(id=>$(id).innerHTML='');$('#fx').textContent='';$('#chartScope').textContent=''};
  $('#modelLine').innerHTML=R.modelTarget==null?'模型参考：还没算出来':`模型参考 <b>${fmtW(R.modelTarget)}</b>${Math.abs(R.target-R.modelTarget)>.01?` → 提报 <b>${fmtW(R.target)}</b>（${R.target>R.modelTarget?'+':''}${((R.target/R.modelTarget-1)*100).toFixed(1)}%）`:''}`;
  $('#reasonWrap').hidden=!(R.modelTarget!=null&&Math.abs(R.target-R.modelTarget)>.01)&&!S.submissionReason;
  // 提报改了却没写理由时自动展开
  if(R.modelTarget!=null&&Math.abs(R.target-R.modelTarget)>.01&&!S.submissionReason.trim())submitOpen=true;
  $('#submitBox').hidden=!submitOpen||(!R.error&&(!R.rows.length||R.target==null));
  if(!light){renderBenchSettings(R);renderProducts(R)}
  if(R.error){$('#hero').innerHTML=`<div class="empty"><b>参数要改一下</b>${esc(R.error)}</div>`;clear();return}
  $('#pPrice').placeholder=fmt2(R.autoPrice);
  $('#storeHint').textContent=`动销门店 ${fmtI(R.nowStores)} 家；全国营业门店近 7 天日均 ${fmtI(NETWORK_STORES)} 家（${md(BUILTIN.network?.asof||ASOF)}）。杯均价留空 = 对标均价 ${fmt2(R.autoPrice)} 元。`;
  if(!R.rows.length&&R.method==='sku'){
    $('#hero').innerHTML=`<div class="empty"><b>先加本次产品</b>左边「本次产品」里，每个产品选一个历史单品参考。${S.sel.size?`<p><button class="btn pri" type="button" id="heroProd">按勾选的对标带入单品</button></p>`:'也可以先勾选对标，再一键带入。'}</div>`;
    if($('#heroProd'))$('#heroProd').onclick=()=>{prodFromSel(false);renderAll(false)};
    clear();return;
  }
  if(!R.rows.length){
    const rec=recommendations(DATA,recOpts());
    $('#hero').innerHTML=`<div class="empty"><b>先选 2–3 个对标</b>左边勾选，或者直接用推荐的。${rec.length?`<p><button class="btn pri" type="button" id="heroRec">用推荐的 ${rec.length} 个</button></p>`:''}</div>`;
    if($('#heroRec'))$('#heroRec').onclick=()=>applyRecommendations(false);
    clear();return;
  }
  if(R.target==null){$('#hero').innerHTML=`<div class="empty"><b>还没算出来</b>检查一下对标和参数。</div>`;clear();return}
  const {N,price,target,back,backAct}=R,cups=target/price,adjusted=Math.abs(target-R.modelTarget)>.01;
  const toggle=`<button type="button" class="link-btn" id="submitToggle" aria-expanded="${submitOpen}" aria-controls="submitBox">${submitOpen?'收起':'改提报'}</button>`;
  let backHtml='';
  if(back){const r=backAct.v/target,cls=r>=1?'good':r>=.85?'warn':'bad';backHtml=`<div class="back-line">回测对照 ${esc(back.name)}：${backAct.ext?'外推':'实际'} ${fmtW(backAct.v)}，<span class="pill ${cls}">${pct(r)}</span>${backAct.ext?' 不能当实际达成':''}</div>`}
  $('#hero').innerHTML=`<div class="hero"><div><div class="hero-k">${N} 天${adjusted?'提报':''}目标</div><div class="hero-v num">${(target/1e4).toFixed(1)}<small>万</small></div><div class="hero-s">${adjusted?`模型参考 ${fmtW(R.modelTarget)}（${target>R.modelTarget?'+':''}${((target/R.modelTarget-1)*100).toFixed(1)}%），`:''}${methodName(R.method)}，${R.rows.length} 个${R.method==='sku'?'产品':'对标'}${wdOn()&&R.method==='sku'?`，按${weekOf(S.launch)}首发`:''}${toggle}</div></div>
    <dl class="facts"><div><dt>总杯数</dt><dd><b class="num">${fmtI(cups)}</b><span>杯</span></dd></div><div><dt>每店每天</dt><dd><b class="num">${(cups/R.nowStores/N).toFixed(1)}</b><span>杯</span></dd></div><div><dt>杯均价</dt><dd><b class="num">${fmt2(price)}</b><span>元</span></dd></div></dl></div>
    <div class="ladder" role="list" aria-label="目标档位">${[1,1.1,1.2,1.3].map(t=>`<div class="step${t===1?' base':''}" role="listitem"><span>${Math.round(t*100)}%${t===1?'<em>目标</em>':''}</span><b class="num">${(target*t/1e4).toFixed(1)}<small>万</small></b><small class="num">${fmtW(cups*t)}杯</small><i style="width:${(t/1.3*100).toFixed(1)}%"></i></div>`).join('')}</div>${R.method==='sku'&&R.fullTarget&&Math.abs(R.fullTarget/R.modelTarget-1)>.005?`<div class="full-line">${fullSellOn()?`按参考期实际动销只有 <b>${fmtW(R.fullTarget)}</b>（${fmtI(R.fullCups)} 杯）：满在售多 ${pct(R.modelTarget/R.fullTarget-1)}，多出来的是在售门店、断货和下架补回的量。`:`满在售参考 <b>${fmtW(R.fullTarget)}</b>（${fmtI(R.fullCups)} 杯，多 ${pct(R.fullTarget/R.modelTarget-1)}）：门店全期在卖、不断货时能到这么多。只作参考。`}</div>`:''}${backHtml}`;
  renderHorizon(R);
  const notes=calculationWarnings(R);
  $('#warnLine').innerHTML=warnChips(R,notes);
  $('#tgtSum').textContent=R.method==='sku'?'产品明细':'对标明细';$('#tgtSub').textContent=R.method==='sku'?'每个产品多少杯，延售和异常日怎么处理':'每个对标贡献多少';
  if(R.method==='sku'){
    const prow=R.items.map(it=>{const c=it.cumA[N-1]*R.adj,f=it.cumF[N-1]*R.adj;return `<tr><td>${esc(it.prod.name)}</td><td>${it.parts.map(x=>esc(x.s.name)).join(' + ')}<small class="sub" style="display:block">${esc(it.p.name)} · ${dateCN(it.s.launch||it.p.launch)}</small></td><td class="r num">${fmtI(c)}${it.fitFrom!=null&&N>=it.fitFrom?'<span class="est">外推</span>':''}</td><td class="r num">${fmtI(f)}</td><td class="r num">${(c/R.nowStores/N).toFixed(1)}</td><td class="r num">${fmt2(it.price)}${it.priceAuto?'':'<span class="est">改</span>'}</td><td class="r num">${fmtW(c*it.price)}</td><td style="white-space:normal;min-width:280px;font-size:12px">${it.notes.map(esc).join('<br>')||'—'}</td></tr>`}).join('');
    const trow=[1,1.1,1.2,1.3].map(t=>{const g=target*t,c=g/price;return `<tr class="${t===1?'base':''}"><td colspan="2" class="c">${t===1?'100% 目标':Math.round(t*100)+'% 档'}</td><td class="r num">${fmtI(c)}</td><td></td><td class="r num">${(c/R.nowStores/N).toFixed(1)}</td><td class="r num">${fmt2(price)}</td><td class="r num">${fmtW(g)}</td><td></td></tr>`}).join('');
    $('#tgtTbl').innerHTML=`<thead><tr><th>产品</th><th>参考单品</th><th class="r">${N} 天杯数</th><th class="r">${refCaliber()}</th><th class="r">每店每天</th><th class="r">杯均价</th><th class="r">GMV</th><th>说明</th></tr></thead><tbody>${prow}<tr class="sep"><td colspan="8">本次：动销门店 ${fmtI(R.nowStores)} 家，杯数按${mainCaliber()}</td></tr>${trow}</tbody>`;
  }else{
  // 对标明细
  const brow=R.rows.map(r=>{const p=r.p,c=r.act/r.benchPrice,sd=p.store?c/p.store/N:null;
    return `<tr><td class="c"><span class="lv ${lvCls(p.level)}">${esc(lvText(p.level))}</span></td><td>${esc(p.name)}</td><td class="num">${dateCN(p.launch_real||p.launch)}</td><td class="r num">${fmtW(r.act)}${r.ext?'<span class="est">外推</span>':r.interpolated?'<span class="est">插值</span>':''}</td><td class="r num">${fmtI(c)}</td><td class="r num">${sd==null?'—':sd.toFixed(1)}</td><td class="r num">×${r.sc.toFixed(3)}</td><td class="r num">${r.benchPrice}${r.priceEstimated?'<span class="est">估</span>':''}</td><td class="r num">${(r.share*100).toFixed(1)}%</td></tr>`}).join('');
  const trow=[1,1.1,1.2,1.3].map(t=>{const g=target*t,c=g/price;return `<tr class="${t===1?'base':''}"><td colspan="3" class="c">${t===1?'100% 目标':Math.round(t*100)+'% 档'}</td><td class="r num">${fmtW(g)}</td><td class="r num">${fmtI(c)}</td><td class="r num">${(c/R.nowStores/N).toFixed(1)}</td><td colspan="3"></td></tr>`}).join('');
  $('#tgtTbl').innerHTML=`<thead><tr><th class="c">级别</th><th>对标项目</th><th>上线</th><th class="r">${N} 天 GMV</th><th class="r">杯数</th><th class="r">每店每天</th><th class="r">门店折算</th><th class="r">杯均价</th><th class="r">权重</th></tr></thead><tbody>${brow}<tr class="sep"><td colspan="9">本次：动销门店 ${fmtI(R.nowStores)} 家，杯均价 ${fmt2(price)} 元</td></tr>${trow}</tbody>`;
  }
  $('#fx').textContent=formulaText(R);
  $('#proposalPreview').innerHTML=proposalHTML(planningFields(R));
  if(!light)renderChart(R);
  if(typeof renderDocAgent==='function')renderDocAgent();
}
function renderAll(inputs=true){
  if(inputs)renderInputs();
  const R=compute();
  renderFilters();renderRec();renderList();renderResult(R);
}
function reload(){buildData();$('#asof').textContent=`${DATA.length} 个对标 · 数据截至 ${md(ASOF)}`;renderAll();if(!$('#tab-lib').hidden)renderLib();if(!$('#tab-hist').hidden)renderHist();if(!$('#tab-data').hidden)renderDataTab()}

/* ---------- 曲线图 ---------- */
function syncChartColors(list){
  const ids=list.slice(0,3);
  for(const id of chartColors.keys())if(!ids.includes(id))chartColors.delete(id);
  for(const id of ids)if(!chartColors.has(id))chartColors.set(id,[1,2,3].find(c=>![...chartColors.values()].includes(c)));
  return ids;
}
function chartDailyProfile(p){
  const daily=p.daily||[],dcum=cumArr(daily),overlap=p.pts.filter(([n])=>n<=daily.length);
  const compatible=daily.length>0&&overlap.length>0&&daily.every(v=>Number.isFinite(v)&&v>=0)&&overlap.every(([n,v])=>Math.abs(dcum[n-1]-v)<=Math.max(1,n));
  return {compatible,dcum};
}
function observedChartPoints(p,mode,H){
  const points=new Map(),profile=chartDailyProfile(p),end=Math.min(H,p.maxDay);
  if(profile.compatible)(mode==='cum'?profile.dcum:p.daily).slice(0,end).forEach((v,i)=>points.set(i+1,v));
  if(mode==='cum')p.pts.forEach(([n,v])=>{if(n<=end)points.set(n,v)});
  else p.pts.forEach(([n,v],i)=>{if(n>end)return;if(n===1)points.set(n,v);else if(i&&p.pts[i-1][0]===n-1)points.set(n,v-p.pts[i-1][1])});
  return [...points].filter(([n,v])=>n>=1&&Number.isFinite(v)).sort((a,b)=>a[0]-b[0]);
}
function observedAverageIntervals(p,H){
  const out=[];let prev=0,total=0;
  for(const [day,value] of [...p.pts].sort((a,b)=>a[0]-b[0])){
    if(day<=prev||!Number.isFinite(value)||value<total)continue;
    if(prev<H)out.push({from:prev+1,to:Math.min(day,H),sourceTo:day,value:(value-total)/(day-prev)});
    prev=day;total=value;if(day>=H)break;
  }
  return out;
}
function observedSeriesPath(s,mode,x,y){
  if(mode==='average')return s.intervals.map(r=>`M${x(r.from)},${y(r.value)} L${x(r.to)},${y(r.value)}`).join(' ');
  return s.points.map(([t,v],i)=>`${i&&(mode==='cum'||t===s.points[i-1][0]+1)?'L':'M'}${x(t)},${y(v)}`).join(' ');
}
function forecastDayInfo(R,t){
  if(t<1||t>R.N||R.modelTarget==null)return {daily:null,cumulative:null,reason:'测算区间外'};
  const cumulative=chartForecastCum(R,t),daily=cumulative-chartForecastCum(R,t-1);
  return {daily,cumulative,reason:`模型预测${t===1?'':`，当天 = D${t} 累计 − D${t-1} 累计`}${R.rows.some(r=>t>r.p.maxDay)?'，部分对标是外推':''}${Math.abs(R.target-R.modelTarget)>.01?'，没分摊提报差额':''}`};
}
function niceStep(v){const p=Math.pow(10,Math.floor(Math.log10(v)));const n=v/p;return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*p}
function renderChart(R){
  const chart=$('#chart');
  if(!R.rows.length||R.modelTarget==null){chart.innerHTML='';return}
  const {N}=R,H=Math.min(60,N<=14?2*N:N+10),limit=Math.min(N,H),cumulative=chartView==='cum',average=chartView==='average',viewLabel=cumulative?'累计':average?'区间日均':'日销';
  const sku=R.method==='sku',ids=syncChartColors(sku?R.items.map((it,i)=>'prod:'+i+':'+it.prod.ref):[...S.sel].filter(id=>R.rows.some(r=>r.p.id===id)));
  const series=sku?ids.map((id,i)=>{const it=R.items[i],obs=it.obs.slice(0,H).map(v=>v*it.price*R.adj),c=cumArr(obs),pts=(cumulative?c:obs).map((v,j)=>[j+1,v]);
    const intervals=[];for(let a=1;a<=obs.length;a+=7){const b=Math.min(obs.length,a+6);intervals.push({from:a,to:b,value:obs.slice(a-1,b).reduce((x,y)=>x+y,0)/(b-a+1)})}
    return {id,name:it.prod.name,color:`var(--viz-bench-${chartColors.get(id)})`,intervals,points:average?intervals.flatMap(v=>v.from===v.to?[[v.from,v.value]]:[[v.from,v.value],[v.to,v.value]]):pts}}):ids.map(id=>{const r=R.rows.find(r=>r.p.id===id),intervals=observedAverageIntervals(r.p,H).map(v=>({...v,value:v.value*r.sc}));return {id,name:r.p.name,color:`var(--viz-bench-${chartColors.get(id)})`,intervals,points:average?intervals.flatMap(v=>v.from===v.to?[[v.from,v.value]]:[[v.from,v.value],[v.to,v.value]]):observedChartPoints(r.p,chartView,H).map(([t,v])=>[t,v*r.sc])}});
  const fc=Array.from({length:limit},(_,i)=>[i+1,cumulative?chartForecastCum(R,i+1):chartForecastCum(R,i+1)-chartForecastCum(R,i)]);
  $('#chartTitle').textContent=viewLabel+' GMV';
  $$('#chartMode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===chartView));
  const sparse=!cumulative&&!average&&series.some(s=>s.points.length<2);
  if(sku)$('#chartScope').textContent=`细线是各产品参考单品的历史实际（已按当天全国门店折到本次规模，没挪星期，下架后断开）；粗线是全部产品合计的预测${R.items.length>3?'；图里只画前 3 个产品':''}`;else $('#chartScope').textContent=(cumulative?'对标是真实累计，已按门店折算':average?'对标是两个统计点之间的平均日销，不是逐日实绩':'只画能核实的日销，缺的日子留空'+(sparse?'；有的对标没有日数据，可以看累计或区间日均':''))+(R.rows.length>3?`；图里只画前 3 个对标`:'');
  const W=Math.max(260,chart.clientWidth),Ht=W<480?340:340;
  const ml=49,mr=Math.min(170,Math.max(104,W*.3)),mt=28,mb=32,right=W-mr,bottom=Ht-mb,iw=right-ml,ih=bottom-mt;
  const max=Math.max(1,cumulative&&N<=H?R.target:0,...fc.map(p=>p[1]),...series.flatMap(s=>s.points.map(p=>p[1]))),step=niceStep(max/4),ymax=Math.ceil(max/step)*step;
  const x=t=>ml+(t-1)/(H-1)*iw,y=v=>bottom-v/ymax*ih;
  const path=pts=>pts.map(([t,v],i)=>`${i?'L':'M'}${x(t).toFixed(2)},${y(v).toFixed(2)}`).join('');
  let grid='';for(let v=0;v<=ymax+step*.01;v+=step)grid+=`<line x1="${ml}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${ml-7}" y="${y(v)+4}" text-anchor="end">${(v/1e4).toLocaleString('zh-CN',{maximumFractionDigits:2})}万</text>`;
  const cand=[...new Set([1,3,7,14,21,30,60,N,H].filter(t=>t<=H))].sort((a,b)=>a-b),ticks=[1];
  for(const t of cand.slice(1))if(x(t)-x(ticks.at(-1))>=32&&x(H)-x(t)>=30)ticks.push(t);
  ticks.push(H);
  const xt=[...new Set(ticks)].map(t=>`<text class="ax" x="${x(t)}" y="${Ht-10}" text-anchor="middle">D${t}</text>`).join('');
  const bench=series.map(s=>`<g data-bench="${esc(s.id)}"><path d="${observedSeriesPath(s,chartView,x,y)}" fill="none" stroke="${s.color}" stroke-width="1.5"/>${s.points.map(([t,v])=>`<circle cx="${x(t)}" cy="${y(v)}" r="2.3" fill="${s.color}"/>`).join('')}</g>`).join('');
  const measure=document.createElement('canvas').getContext('2d');measure.font='12px '+getComputedStyle(chart).fontFamily;
  const wrap=text=>{const lines=[];let line='';for(const ch of text){if(line&&measure.measureText(line+ch).width>mr-23){lines.push(line);line=ch}else line+=ch}if(line)lines.push(line);return lines.length>2?[lines[0],lines[1].slice(0,-1)+'…']:lines};
  const ends=series.filter(s=>s.points.length>0).map(s=>({id:s.id,text:s.name,color:s.color,point:s.points.at(-1)}));
  const adjusted=Math.abs(R.target-R.modelTarget)>.01;
  ends.push({id:'forecast',text:cumulative?(N>H?`D${H} 模型 ${fmtW(fc.at(-1)[1])}`:`${adjusted?'模型':'目标'} ${fmtW(R.modelTarget)}`):`D${limit} 预测 ${fmtW(fc.at(-1)[1])}`,color:'var(--viz-forecast)',point:fc.at(-1)});
  if(adjusted&&cumulative&&N<=H)ends.push({id:'submitted',text:`提报 ${fmtW(R.target)}`,color:'var(--viz-target-bg)',point:[N,R.target]});
  const labels=ends.map(s=>({...s,lines:wrap(s.text),anchor:y(s.point[1])})).map(s=>({...s,height:s.lines.length*15+8})).sort((a,b)=>a.anchor-b.anchor);
  let cur=mt;for(const l of labels){l.top=Math.max(cur,Math.min(bottom-l.height,l.anchor-l.height/2));cur=l.top+l.height+5}
  let ceil=bottom;for(let i=labels.length-1;i>=0;i--){const l=labels[i];l.top=Math.min(l.top,ceil-l.height);ceil=l.top-5}
  const labelSvg=labels.map(l=>`<g class="end-label"><title>${esc(l.text)}</title><path d="M${x(l.point[0])},${y(l.point[1])} L${right+5},${l.top+11} H${right+10}" fill="none" stroke="var(--line-strong)"/><circle cx="${right+13}" cy="${l.top+11}" r="3" fill="${l.color}"/><text x="${right+21}" y="${l.top+15}">${l.lines.map((line,i)=>`<tspan x="${right+21}" dy="${i?15:0}">${esc(line)}</tspan>`).join('')}</text></g>`).join('');
  const targetY=cumulative?R.target:fc[Math.min(N,H)-1][1];
  const point=N<=H?`<line x1="${x(N)}" x2="${x(N)}" y1="${mt}" y2="${bottom}" stroke="var(--line)"/><circle id="targetPoint" cx="${x(N)}" cy="${y(targetY)}" r="5" fill="var(--viz-target-bg)" stroke="var(--viz-forecast)" stroke-width="1.5"><title>第 ${N} 天 ${cumulative?'目标 '+fmtW(R.target):'预测日销 '+fmtW(targetY)}</title></circle>`:'';
  chart.innerHTML=`<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${viewLabel} GMV 曲线，目标 ${fmtW(R.target)}"><rect class="target-region" x="${ml}" y="${mt}" width="${Math.max(4,x(limit)-ml)}" height="${ih}"/><g class="grid">${grid}</g>${xt}${bench}<path id="forecastLine" d="${path(fc)}" fill="none" stroke="var(--viz-forecast)" stroke-width="2.6"/>${point}${labelSvg}<line id="cx" y1="${mt}" y2="${bottom}" stroke="var(--faint)" visibility="hidden"/><circle id="cdot" r="3.5" fill="var(--viz-forecast)" visibility="hidden"/><rect x="${ml}" y="${mt}" width="${iw}" height="${ih}" fill="transparent" id="hit"/></svg><div class="tip" id="tip" hidden role="status"></div>`;
  $('#legend').innerHTML=`<span><i style="background:var(--viz-forecast)"></i>模型预测</span>${series.map(s=>`<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}<span><i style="background:var(--viz-target-bg);height:10px;opacity:.6"></i>测算区间 D1–D${N}</span>`;
  const svg=chart.querySelector('svg'),tip=$('#tip'),hit=$('#hit');
  const move=ev=>{
    const rect=svg.getBoundingClientRect(),box=chart.getBoundingClientRect(),pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;
    const loc=pt.matrixTransform(svg.getScreenCTM().inverse()),t=Math.min(H,Math.max(1,Math.round((loc.x-ml)/iw*(H-1)+1))),pred=fc[t-1]?.[1];
    $('#cx').setAttribute('x1',x(t));$('#cx').setAttribute('x2',x(t));$('#cx').setAttribute('visibility','visible');
    $('#cdot').setAttribute('visibility',pred==null?'hidden':'visible');if(pred!=null){$('#cdot').setAttribute('cx',x(t));$('#cdot').setAttribute('cy',y(pred))}
    const row=(color,name,value)=>`<div class="tip-row"><i class="viz-dot" style="background:${color}"></i><span>${esc(name)} <b>${value}</b></span></div>`;
    const info=forecastDayInfo(R,t);
    tip.innerHTML=`<b>第 ${t} 天</b><div class="tip-big"><span class="sub">预计当天 GMV</span><strong>${info.daily==null?'—':fmtW(info.daily)}</strong></div>`+row('var(--viz-forecast)','预计累计',info.cumulative==null?'—':fmtW(info.cumulative))+series.map(s=>{const iv=average?s.intervals.find(v=>v.from<=t&&v.to>=t):null,val=average?iv?.value:s.points.find(([d])=>d===t)?.[1];return row(s.color,s.name,val==null?'—':fmtW(val))}).join('')+`<div class="tip-reason">${esc(info.reason)}</div>`;
    const px=x(t)/W*rect.width,py=Math.max(0,Math.min(box.height,ev.clientY-box.top)),leftSide=x(t)>(ml+right)/2;
    const avail=leftSide?px-12:box.width-px-12;
    tip.style.width=Math.max(1,Math.min(250,avail))+'px';tip.hidden=false;
    const tw=tip.offsetWidth,th=tip.offsetHeight;
    tip.style.left=Math.max(6,Math.min(box.width-tw-6,leftSide?px-tw-8:px+8))+'px';
    tip.style.top=Math.max(6,Math.min(box.height-th-6,py-th/2))+'px';
  };
  const leave=()=>{tip.hidden=true;['#cx','#cdot'].forEach(id=>$(id).setAttribute('visibility','hidden'))};
  hit.addEventListener('pointermove',move);hit.addEventListener('pointerdown',move);chart.onpointerleave=leave;hit.addEventListener('pointercancel',leave);
}
$('#chartMode').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;chartView=b.dataset.view;renderChart(compute())});
let chartWidth=0;
new ResizeObserver(entries=>{const w=Math.round(entries[0].contentRect.width);if(w>0&&w!==chartWidth){chartWidth=w;const R=compute();if(R.rows.length)renderChart(R)}}).observe($('#chart'));
$('#copyFx').onclick=()=>{const R=compute();if(R.rows.length)copy(formulaText(R),'算法说明')};
