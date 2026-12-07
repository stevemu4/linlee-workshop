/* ===== records.js：方案模块、保存测算、CSV/PNG 导出、记录与备份 ===== */
function adjustmentReason(r){return r.params.adjustReason?.trim()||((r.params.adj!==100||new Set(r.benchmarks.map(b=>b.weight??1)).size>1)?'未记录（调了权重或人工系数）':'等权，人工系数 100%')}
function submissionReason(r){return r.params.submissionReason?.trim()||(Math.abs(r.target-(r.modelTarget??r.target))>.01?'待填写提报理由':'采用模型值')}
function projectPeriod(start,N){
  const iso=normDate(start);if(!iso)return '日期待定';
  return `${iso} 至 ${addDays(iso,N-1)}（共 ${N} 天）`;
}
function planningFields(R){
  return {
    name:S.name||'未命名测算',asof:ASOF,
    params:{N:S.N,stores:S.stores,rate:S.rate,price:S.price,adj:S.adj,scale:S.scale,back:S.back,method:S.method,sel:R.method==='sku'?[...new Set(R.rows.map(r=>r.p.id))]:R.rows.map(r=>r.p.id),launch:S.launch,level:S.level,tag:S.tag,weights:{...S.weights},benchPrices:{...S.benchPrices},adjustReason:S.adjustReason,submitted:S.submitted,submissionReason:S.submissionReason,products:(S.products||[]).map(x=>({...x})),weekdayAdj:S.weekdayAdj!==false,fullSell:S.fullSell!==false},
    target:R.target,modelTarget:R.modelTarget,fullTarget:R.fullTarget??null,price:R.price,nowStores:R.nowStores,modelCurve:R.method==='curve'?{P:R.comb.P,k:R.comb.k,B:R.comb.B}:null,
    benchmarks:R.method==='sku'?R.items.map(it=>({id:it.prod.ref,name:it.prod.name,sku:it.parts.map(x=>x.s.name).join(' + '),project:it.p.name,launch:it.s.launch||it.p.launch,level:it.p.level,tag:it.p.tag,source:'BI 单品',price:it.price,priceEstimated:false,stores:null,actual:it.cumA[R.N-1]*it.price*R.adj,cups:it.cumA[R.N-1]*R.adj,fullCups:it.cumF[R.N-1]*R.adj,weight:1,share:1,scale:1,interpolated:false,extrapolated:it.fitFrom!=null&&R.N>=it.fitFrom,notes:it.notes,flags:[]})):R.rows.map(r=>({id:r.p.id,name:r.p.name,launch:r.p.launch_real||r.p.launch,level:r.p.level,tag:r.p.tag,source:r.p.src,price:r.benchPrice,priceEstimated:r.priceEstimated,stores:r.p.store,storeDerived:false,actual:r.act,interpolated:r.interpolated,scale:S.method==='cups'?R.nowStores/r.p.store:r.sc,weight:r.weight,share:r.share,extrapolated:r.ext,flags:r.p.flags||[]})),
    tiers:[1,1.1,1.2,1.3].map(t=>({percent:Math.round(t*100),gmv:R.target*t,cups:R.target*t/R.price,perStore:R.target*t/R.price/R.nowStores/R.N})),
    formula:formulaText(R),warnings:calculationWarnings(R)
  };
}
function proposalSummary(r){
  const p=r.params,model=r.modelTarget??r.target;
  const basis={actual:'参考对标同期累计 GMV，按权重合并',cups:'参考对标店日均杯量，按本次门店和杯均价换算',curve:'参考对标的销售衰减走势拟合',sku:p.fullSell===true?`每个产品参考一个历史单品，按满在售算：每天 销量 ÷ 当天在卖门店 × ${fmtI(r.nowStores)} 家全期在卖，断货、清货、下架的部分补回`:'每个产品参考一个历史单品的每日杯量，按当天全国营业门店折到本次规模（按参考期动销）'}[p.method]||methodName(p.method);
  const scale=p.method==='sku'||p.method==='cups'?'':p.scale?'，按本次门店规模折算':'，保留对标原规模';
  const wd=p.weekdayAdj!==false&&p.launch&&p.method!=='curve'?`，按${weekOf(p.launch)}首发调整了每天的分布`:'';
  return `${basis}${scale}${wd}，人工系数 ${p.adj}%，得到 ${p.N} 天模型参考 ${fmtW(model)}${p.method==='sku'?(p.fullSell===true?'（满在售口径）':'（按参考期动销口径）'):''}。${r.fullTarget&&Math.abs(r.fullTarget/model-1)>.005?(p.fullSell===true?`按参考期实际动销只有 ${fmtW(r.fullTarget)}，只作对比。`:`满在售参考 ${fmtW(r.fullTarget)}，只作参考。`):''}`;
}
function proposalText(r){
  const p=r.params,model=r.modelTarget??r.target;
  return `【${r.name}】${p.N} 天目标\n${p.level&&p.level!=='未分级'?p.level+' 级 · ':''}${p.tag||''}\n测算周期：${projectPeriod(p.launch||'',p.N)}\n数据截至：${r.asof}\n\n一、提报多少\n`+
    `提报 ${fmtW(r.target)}（${fmtI(r.target)} 元），约 ${fmtI(r.target/r.price)} 杯。\n${fmtI(r.nowStores)} 家动销门店，每店每天约 ${(r.target/r.price/r.nowStores/p.N).toFixed(1)} 杯，杯均价 ${fmt2(r.price)} 元。\n`+
    `模型参考 ${fmtW(model)}，提报较模型 ${pct(r.target/model-1)}。理由：${submissionReason(r)}\n\n二、为什么这么定\n${proposalSummary(r)}\n调整理由：${adjustmentReason(r)}\n\n三、${p.method==='sku'?'本次产品':'参考的项目'}\n`+
    r.benchmarks.map(b=>b.sku?`• ${b.name}（参考 ${b.project} 的 ${b.sku}）：${p.N} 天 ${fmtI(b.cups)} 杯 / ${fmtW(b.actual)}，杯均价 ${fmt2(b.price)} 元${Math.abs(b.fullCups/b.cups-1)>.005?`，${p.fullSell===true?'按参考期动销':'满在售'} ${fmtI(b.fullCups)} 杯`:''}${(b.notes||[]).length?'；'+b.notes.join('；'):''}`:`• ${b.name}（${b.launch}）：${p.N} 天 ${fmtW(b.actual)}${b.extrapolated?'（外推）':b.interpolated?'（插值）':''}，权重 ${((b.share??1/r.benchmarks.length)*100).toFixed(1)}%，门店 ${b.stores==null?'未填':fmtI(b.stores)}，杯均价 ${fmt2(b.price)} 元`).join('\n')+
    `\n\n四、档位\n`+r.tiers.map(t=>`${t.percent}%：${fmtW(t.gmv)} / ${fmtI(t.cups)} 杯 / 每店每天 ${t.perStore.toFixed(1)} 杯`).join('\n')+
    `\n110% / 120% / 130% 是管理档位，不是概率。\n\n五、注意\n`+[...new Set(r.warnings)].map(w=>'• '+w).join('\n')+`\n\n附：计算明细\n${r.formula}`;
}
function proposalHTML(r){
  const p=r.params,model=r.modelTarget??r.target,adjusted=Math.abs(r.target-model)>.01;
  return `<h4>【${esc(r.name)}】${p.N} 天目标</h4><p class="p-muted">${esc(projectPeriod(p.launch||'',p.N))}，数据截至 ${esc(r.asof)}</p>
    <div class="p-kpis"><div><span>提报 GMV</span><strong>${fmtW(r.target)}</strong><small>${fmtI(r.target)} 元</small></div><div><span>目标杯数</span><strong>${fmtI(r.target/r.price)}</strong><small>杯均价 ${fmt2(r.price)} 元</small></div><div><span>每店每天</span><strong>${(r.target/r.price/r.nowStores/p.N).toFixed(1)} 杯</strong><small>${fmtI(r.nowStores)} 家 × ${p.N} 天</small></div></div>
    <div class="p-sec"><b>为什么这么定</b><p>${esc(proposalSummary(r))}${adjusted?` 提报较模型 ${pct(r.target/model-1)}，理由：${esc(submissionReason(r))}`:''}</p><p class="p-muted">调整理由：${esc(adjustmentReason(r))}</p></div>
    <div class="p-sec"><b>${p.method==='sku'?'本次产品':'参考的项目'}</b><ul>${r.benchmarks.map(b=>b.sku?`<li>${esc(b.name)}（参考 ${esc(b.sku)}）${p.N} 天 ${fmtI(b.cups)} 杯 / ${fmtW(b.actual)}</li>`:`<li>${esc(b.name)}（${esc(b.launch)}）${p.N} 天 ${fmtW(b.actual)}${b.extrapolated?'（外推）':''}，权重 ${((b.share??1/r.benchmarks.length)*100).toFixed(1)}%</li>`).join('')}</ul></div>
    <div class="p-sec"><b>档位</b><p>${r.tiers.map(t=>`${t.percent}% ${fmtW(t.gmv)}`).join('　')}</p></div>`;
}

/* ---------- 保存与导出 ---------- */
function makeSnapshot(){
  const R=compute();
  if(R.error)throw Error(R.error);
  if(!R.rows.length)throw Error(R.method==='sku'?'先加本次产品':'先选对标');
  if(R.modelTarget==null)throw Error('还没算出目标，检查一下参数');
  const block=blockingIssues(R);if(block.length)throw Error('保存前请'+block.join('、'));
  if(!Number.isFinite(R.target)||R.target<=0||R.nowStores<1)throw Error('结果无效，检查参数');
  const f=planningFields(R);
  return {...f,schema:2,projectId:PROJ.activeId,id:globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2),savedAt:new Date().toISOString(),
    back:R.back?{id:R.back.id,name:R.back.name,actual:R.backAct.v,extrapolated:R.backAct.ext}:null,
    daily:Array.from({length:S.N},(_,i)=>chartForecastCum(R,i+1)-chartForecastCum(R,i))};
}
function snapshotOrToast(){try{return makeSnapshot()}catch(e){toast(e.message);if(/理由/.test(e.message)){$('#moreBox').open=/调整/.test(e.message)||$('#moreBox').open;if(/提报/.test(e.message))openSubmit()}return null}}
const closeMenus=()=>$$('details.menu[open]').forEach(d=>d.open=false);
$('#saveRecord').onclick=()=>{const rec=snapshotOrToast();if(!rec)return;store.records.unshift(rec);if(!save()){store.records.shift();return}toast('已保存到「记录」')};
function filename(s){return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'测算'}
function download(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}
function csvText(rec){
  const rows=[['林里新品测算台',rec.name],['保存时间',rec.savedAt],['数据截至',rec.asof],['算法',methodName(rec.params.method)],['测算天数',rec.params.N],['门店总数',rec.params.stores],['参与率%',rec.params.rate],['动销门店',rec.nowStores],['杯均价',rec.price],['人工系数%',rec.params.adj],[],['档位','GMV（元）','杯数','每店每天杯数']];
  rec.tiers.forEach(t=>rows.push([t.percent+'%',t.gmv.toFixed(2),Math.round(t.cups),t.perStore.toFixed(2)]));
  rows.push([],['对标项目','上线','来源','累计GMV','门店折算','对标门店','杯均价','权重','口径']);
  rec.benchmarks.forEach(b=>rows.push([b.sku?`${b.name}（参考 ${b.sku}）`:b.name,b.launch,b.source,b.actual.toFixed(2),b.scale.toFixed(6),b.stores??'',b.price,(b.share*100).toFixed(2)+'%',b.sku?(b.extrapolated?'按单品·外推':'按单品'):b.extrapolated?'外推':b.interpolated?'插值':'统计点']));
  rows.push([],['模型参考',rec.modelTarget],['提报目标',rec.target],['日期',projectPeriod(rec.params.launch||'',rec.params.N)],['调整理由',adjustmentReason(rec)],['提报理由',submissionReason(rec)],['算法说明',rec.formula]);rec.warnings.forEach(w=>rows.push(['提醒',w]));
  if(rec.back)rows.push(['回测对照',rec.back.name,rec.back.actual.toFixed(2),rec.back.extrapolated?'外推':'实际']);
  const cell=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  return '﻿'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
}
function exportCsv(rec){download(new Blob([csvText(rec)],{type:'text/csv;charset=utf-8'}),filename(rec.name)+'_目标表.csv')}
$('#exportCsv').onclick=()=>{closeMenus();const r=snapshotOrToast();if(r)exportCsv(r)};
$('#copyProposal').onclick=()=>{closeMenus();const r=snapshotOrToast();if(r)copy(proposalText(r),'方案文字')};
$('#copyTbl').onclick=()=>{closeMenus();const r=snapshotOrToast();if(!r)return;
  const rows=[['对标项目','上线','累计GMV（元）','杯均价','杯数','每店每天','门店折算','权重'],...r.benchmarks.map(b=>[b.name,b.launch,Math.round(b.actual),b.price,Math.round(b.actual/b.price),b.stores?(b.actual/b.price/b.stores/r.params.N).toFixed(2):'未填门店',b.scale.toFixed(4),(b.share*100).toFixed(1)+'%']),[],['档位','GMV（元）','杯数','每店每天'],...r.tiers.map(t=>[t.percent+'%',Math.round(t.gmv),Math.round(t.cups),t.perStore.toFixed(2)]),['模型参考',Math.round(r.modelTarget)],['提报',Math.round(r.target)]];
  copy(rows.map(row=>row.map(v=>String(v).replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n'),'目标表')};
async function exportPng(rec){
  try{
    await document.fonts.ready;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),st=getComputedStyle(document.documentElement);
    // 图片要发给别人看，固定用浅色，不跟着深色模式走
    const C={bg:'#FFFFFF',ink:'#16241B',muted:'#5D6C62',line:'#DCE4DB',green:'#029B35',lemon:'#F5CF2E',soft:'#FFF5CC',lemonInk:'#2A2406'};
    const W=1280,pad=64,cw=W-pad*2,cmds=[];let y=60;
    const font=(size,bold)=>`${bold?'600 ':''}${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
    const wrap=(text,width,size=22)=>{ctx.font=font(size,false);let line='',out=[];for(const ch of String(text)){if(ch==='\n'){out.push(line);line=''}else if(line&&ctx.measureText(line+ch).width>width){out.push(line);line=ch}else line+=ch}out.push(line);return out};
    const text=(v,x,yy,size=22,bold=false,color=C.ink)=>cmds.push(()=>{ctx.font=font(size,bold);ctx.fillStyle=color;ctx.fillText(v,x,yy)});
    const rect=(x,yy,w,h,color)=>cmds.push(()=>{ctx.fillStyle=color;ctx.fillRect(x,yy,w,h)});
    const para=(v,size=21,color=C.muted)=>{for(const line of wrap(v,cw,size)){text(line,pad,y,size,false,color);y+=size+10}};
    const section=t=>{y+=24;text(t,pad,y,26,true);y+=40};
    rect(pad-16,y-40,cw+32,86,C.lemon);text(rec.name,pad,y+2,34,true,C.lemonInk);text(`${rec.params.level&&rec.params.level!=='未分级'?rec.params.level+' 级  ':''}${rec.params.tag||''}  ${projectPeriod(rec.params.launch||'',rec.params.N)}`,pad,y+34,20,false,C.lemonInk);y+=96;
    para(`${rec.params.N} 天目标 · ${methodName(rec.params.method)} · 数据截至 ${rec.asof}`);
    section('提报目标');
    text(fmtW(rec.target),pad,y+30,56,true);y+=52;para(`模型参考 ${fmtW(rec.modelTarget??rec.target)}，提报理由：${submissionReason(rec)}`);
    const ts=[pad+16,pad+260,pad+590,pad+870];y+=10;['档位','GMV（元）','杯数','每店每天'].forEach((v,i)=>text(v,ts[i],y,20,true));y+=16;
    for(const t of rec.tiers){if(t.percent===100)rect(pad,y,cw,54,C.soft);[t.percent+'%',fmtI(t.gmv),fmtI(t.cups),t.perStore.toFixed(1)].forEach((v,i)=>text(v,ts[i],y+35,24,t.percent===100));y+=54}
    y+=20;para(`${fmtI(rec.nowStores)} 家动销门店，杯均价 ${fmt2(rec.price)} 元。110% / 120% / 130% 是管理档位，不是概率。`,19);
    const skuRec=rec.params.method==='sku';
    section(skuRec?'本次产品':'参考的项目');
    const xs=[pad,470,640,800,960,1100],heads=skuRec?['产品 / 参考单品','GMV','杯数','杯均价','每店每天',rec.params.fullSell===true?'参考期动销杯数':'满在售杯数']:['对标 / 上线','累计 GMV','门店','杯均价','每店每天','权重'];
    heads.forEach((h,i)=>text(h,xs[i],y,19,true));y+=16;
    for(const b of rec.benchmarks){const names=wrap(b.name,380,21),h=Math.max(72,(names.length+1)*28+10),top=y;names.forEach((n,i)=>text(n,xs[0],top+28+i*28,21,true));text(b.sku?`${b.sku}（${b.launch}）`:b.launch,xs[0],top+28+names.length*28,17,false,C.muted);
      (b.sku?[fmtW(b.actual)+(b.extrapolated?'*':''),fmtI(b.cups),String(b.price),(b.cups/rec.nowStores/rec.params.N).toFixed(1),fmtI(b.fullCups)]:[fmtW(b.actual)+(b.extrapolated?'*':''),String(b.stores??'—'),String(b.price),b.stores?(b.actual/b.price/b.stores/rec.params.N).toFixed(1):'—',((b.share??1/rec.benchmarks.length)*100).toFixed(1)+'%']).forEach((v,i)=>text(v,xs[i+1],top+30,21));y+=h;rect(pad,y,cw,1,C.line);y+=8}
    para('* 外推值',17);
    section('模型累计曲线');
    const curve=cumArr(rec.daily),left=pad+90,right=W-pad-20,top=y+10,bottom=y+260,max=Math.max(1,rec.target,...curve)*1.15;
    const X=i=>curve.length===1?(left+right)/2:left+i/(curve.length-1)*(right-left),Y=v=>bottom-v/max*(bottom-top);
    cmds.push(()=>{for(let i=0;i<=4;i++){const yy=bottom-i/4*(bottom-top);ctx.strokeStyle=C.line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.font=font(17,false);ctx.fillStyle=C.muted;ctx.fillText((max*i/4/1e4).toFixed(0)+'万',pad,yy+6)}
      ctx.strokeStyle=C.green;ctx.lineWidth=3;ctx.beginPath();curve.forEach((v,i)=>i?ctx.lineTo(X(i),Y(v)):ctx.moveTo(X(i),Y(v)));ctx.stroke();
      ctx.fillStyle=C.lemon;ctx.beginPath();ctx.arc(X(curve.length-1),Y(rec.target),7,0,Math.PI*2);ctx.fill()});
    [...new Set([1,Math.ceil(rec.params.N/2),rec.params.N])].forEach(d=>text('D'+d,X(d-1)-12,bottom+28,17,false,C.muted));y=bottom+60;
    section('注意');for(const n of [...new Set(rec.warnings)])para('• '+n,19);
    y+=16;para(`保存于 ${new Date(rec.savedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}`,17);
    canvas.width=W;canvas.height=Math.ceil(y+36);ctx.fillStyle=C.bg;ctx.fillRect(0,0,W,canvas.height);cmds.forEach(fn=>fn());
    const blob=await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('图片生成失败')),'image/png'));
    download(blob,filename(rec.name)+'_方案目标.png');toast('方案图片已导出');
  }catch(e){toast('导出失败：'+e.message)}
}
$('#exportPng').onclick=()=>{closeMenus();const r=snapshotOrToast();if(r)exportPng(r)};
document.addEventListener('click',e=>{$$('details.menu[open]').forEach(d=>{if(!d.contains(e.target))d.open=false})});

/* ---------- 记录页 ---------- */
function renderRecords(){
  const t=$('#recordsTbl');
  if(!store.records.length){t.innerHTML='<tbody><tr><td class="empty"><b>还没有记录</b>在目标页点「保存测算」。</td></tr></tbody>';return}
  t.innerHTML='<thead><tr><th>项目</th><th>保存时间</th><th class="r">天数</th><th>算法</th><th class="r">模型 / 提报</th><th>回测对照</th><th></th></tr></thead><tbody>'+store.records.map(r=>{
    const p=r.params.back&&DATA.find(p=>p.id===r.params.back),a=p?actualCum(p,r.params.N):null;
    const actual=a?(a.ext?'数据没到':`${fmtW(a.v)}（${pct(a.v/r.target)}）`):'—';
    return `<tr><td><b>${esc(r.name)}</b></td><td class="num">${esc(new Date(r.savedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}))}</td><td class="r">${r.params.N}</td><td>${methodName(r.params.method)}</td><td class="r num">${fmtW(r.modelTarget??r.target)} / <b>${fmtW(r.target)}</b></td><td>${actual}</td><td>${[['view','查看'],['load','载入'],['csv','表格'],['png','图片'],['delete','删除']].map(([act,l])=>`<button class="btn sm ghost" data-record="${esc(r.id)}" data-act="${act}">${l}</button>`).join('')}</td></tr>`;
  }).join('')+'</tbody>';
}
$('#recordsTbl').onclick=e=>{
  const b=e.target.closest('[data-record]');if(!b)return;
  const r=store.records.find(r=>r.id===b.dataset.record);if(!r)return;
  if(b.dataset.act==='csv')return exportCsv(r);
  if(b.dataset.act==='png')return exportPng(r);
  if(b.dataset.act==='delete'){
    if(!confirm(`删除「${r.name}」这条记录？`))return;
    const before=store.records;store.records=before.filter(x=>x.id!==r.id);if(!save())store.records=before;
    $('#recordDetail').innerHTML='';renderRecords();return;
  }
  if(b.dataset.act==='view'){$('#recordDetail').innerHTML=`<div class="card proposal">${proposalHTML(r)}</div>`;$('#recordDetail').scrollIntoView({block:'nearest'});return}
  if(b.dataset.act==='load'){
    if(r.params.sel.some(id=>!DATA.some(p=>p.id===id))){toast('对标库里少了这条记录用的项目，只能查看或导出');return}
    const legacy=LEGACY_METHODS.includes(r.params.method);
    if(legacy&&!confirm('这条记录使用「'+methodName(r.params.method)+'」。载入时将用衰减曲线重算，历史记录保留。继续吗？'))return;
    const owner=r.projectId&&PROJ.projects.find(p=>p.id===r.projectId);
    if(owner){if(!projSwitch(owner.id))return}
    else{if(!projFlush())return;const p=projCreate({name:r.name,level:r.params.level,tag:r.params.tag,launch:r.params.launch});if(!projInsert(p))return;projApply(p)}
    const {N,stores,rate,price,adj,scale,back,method}=r.params;
    Object.assign(S,{N,stores,rate,price,adj,scale,method:recalcMethod(method),weights:{...(r.params.weights||{})},benchPrices:{...(r.params.benchPrices||{})},adjustReason:r.params.adjustReason||'',submitted:r.params.submitted??null,submissionReason:r.params.submissionReason||'',launch:r.params.launch||S.launch,back:DATA.some(p=>p.id===back)?back:'',name:r.name,sel:new Set(r.params.sel),products:sanitizeProducts(r.params.products),weekdayAdj:r.params.weekdayAdj??false,fullSell:r.params.fullSell===true});
    if(r.params.level)S.level=r.params.level;if(r.params.tag)S.tag=r.params.tag;
    showTab('calc');renderAll();projFlush();
    toast(owner?'已载入到原项目，按当前对标库重算':'已按记录新建项目，按当前对标库重算');
  }
};
$('#backupRecords').onclick=()=>{projFlush();download(new Blob([JSON.stringify({format:'linlee-target-records',version:2,records:store.records,projects:projBackupProjects()},null,2)],{type:'application/json'}),'林里测算台备份_'+todayCN()+'.json')};
function validateBackup(value){
  if(value?.format!=='linlee-target-records'||![1,2].includes(value.version)||!Array.isArray(value.records)||value.records.length>1000)throw Error('不是测算台的备份文件');
  if(value.version===2&&(!Array.isArray(value.projects)||value.projects.length>500||value.projects.some(p=>!projSanitize(p))))throw Error('备份里的项目数据无效');
  const str=(v,max=500)=>typeof v==='string'&&v.length<=max,num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  for(const r of value.records){
    const p=r?.params;
    if(![1,2].includes(r?.schema)||!str(r.id,100)||!str(r.name)||!str(r.asof,10)||!str(r.savedAt,40)||!Number.isFinite(Date.parse(r.savedAt))||!p||!Number.isInteger(p.N)||p.N<1||p.N>90||!['actual','curve','cups','sku'].includes(p.method)||!num(p.stores)||!num(p.rate)||!num(p.adj)||!Array.isArray(p.sel)||!p.sel.every(x=>str(x))||!num(r.target)||r.target<=0||!num(r.price)||!Number.isInteger(r.nowStores)||!str(r.formula,30000)||!Array.isArray(r.warnings))throw Error('记录字段不完整');
    if(!Array.isArray(r.tiers)||r.tiers.length!==4||!Array.isArray(r.benchmarks)||!r.benchmarks.every(b=>str(b.id)&&str(b.name)&&num(b.actual)&&num(b.scale))||!Array.isArray(r.daily)||r.daily.length!==p.N)throw Error('记录数据无效');
    if(r.tiers.some((t,i)=>t.percent!==[100,110,120,130][i]||Math.abs(t.gmv-r.target*t.percent/100)>0.01))throw Error('档位和目标对不上');
  }
  return value.records;
}
$('#restoreRecords').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    if(file.size>10*1024*1024)throw Error('备份不能超过 10 MB');
    const parsed=JSON.parse(await file.text()),records=validateBackup(parsed),before=store.records;
    if(!projFlush())throw Error('当前项目还没保存成功或有冲突，先处理一下。');
    const seen=new Set(before.map(r=>r.id)),added=records.filter(r=>!seen.has(r.id)&&seen.add(r.id));
    store.records=[...added,...before];
    if(!save()){store.records=before;throw Error('没能写入浏览器')}
    let msg='';
    if(parsed.version===2){
      const stored=projReadStore()||[],incoming=parsed.projects.map(projSanitize);let a=0,u=0,s=0;const merged=[...stored];
      const updated=new Set();incoming.forEach(p=>{const i=merged.findIndex(x=>x.id===p.id);if(i<0){merged.push(p);a++}else if(p.updatedAt>merged[i].updatedAt){merged[i]=p;u++;updated.add(p.id)}else s++});
      if(!projWriteStore(merged))throw Error('记录已恢复，但项目没能写入');
      PROJ.projects=merged;
      if(updated.has(PROJ.activeId))projApply(merged.find(x=>x.id===PROJ.activeId),'当前项目已换成备份里更新的版本');
      msg=` 项目：新增 ${a}，更新 ${u}，跳过 ${s}。`;
    }
    renderRecords();$('#recordStatus').textContent=`恢复了 ${added.length} 条记录，跳过 ${records.length-added.length} 条重复的。`+msg;
  }catch(err){$('#recordStatus').textContent='恢复失败：'+err.message}
  e.target.value='';
};
