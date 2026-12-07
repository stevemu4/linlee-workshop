/* ===== library.js：对标库、历史达成、导入项目表、口径页 ===== */
function renderLib(){
  $('#libTbl').innerHTML=`<thead><tr><th>项目</th><th>上线</th><th>级别</th><th>类型</th><th class="r">7 天</th><th class="r">30 天</th><th class="r">60 天</th><th class="r">已有天数</th><th class="r">杯均价</th><th class="r">对标期门店</th><th class="r">首周铺货</th><th class="r">拟合误差</th><th>备注</th></tr></thead><tbody>`+
  DATA.map(p=>{const v=n=>{const a=actualCum(p,n);return a.ext?'<span class="est">—</span>':fmtW(a.v)};
    const e=p.fit.maxErr,ec=e>0.1?'bad':e>0.06?'warn':'good',real=p.launch_real||p.launch;
    return `<tr><td><b>${esc(p.name)}</b></td><td class="num">${dateCN(real)} ${weekOf(real)}</td>
    <td><select class="selcell" data-ov="level" data-id="${esc(p.id)}" aria-label="${esc(p.name)} 级别">${LEVELS.map(l=>`<option ${l===p.level?'selected':''}>${l}</option>`).join('')}</select></td>
    <td><select class="selcell" data-ov="tag" data-id="${esc(p.id)}" aria-label="${esc(p.name)} 类型">${TAGS.map(l=>`<option ${l===p.tag?'selected':''}>${l}</option>`).join('')}</select></td>
    <td class="r num">${v(7)}</td><td class="r num">${v(30)}</td><td class="r num">${v(60)}</td><td class="r num">${p.maxDay}</td>
    <td class="r num">${p.price?fmt2(p.price):'—'}</td>
    <td class="r"><input class="small-inp num" type="number" value="${p.store??''}" placeholder="未填" data-ov="store" data-id="${esc(p.id)}" aria-label="${esc(p.name)} 门店数" title="${esc(p.storeEdited?'已手动修改':p.storeNote||'')}"></td>
    <td class="r num" title="首周卖得最广的单品，日均动销门店 ÷ 全国营业门店">${p.coverage7?Math.round(p.coverage7*100)+'%':'—'}</td>
    <td class="r"><span class="pill ${ec}">${(e*100).toFixed(1)}%</span></td>
    <td style="white-space:normal;min-width:240px;font-size:12px;color:var(--muted)">${esc(p.src)}${(p.flags||[]).length?'：'+p.flags.map(esc).join('；'):''}${p.src==='手动添加'?` <button class="btn sm ghost" data-del="${esc(p.id)}">删除</button>`:''}</td></tr>`}).join('')+'</tbody>';
  renderMarks();
}
/* ---------- 单品异常日 ---------- */
let marksFilter='todo';
const MARK_TYPE={stockout:'断货',clearance:'清货',spike:'冲高'};
function renderMarks(){
  const list=[];
  DATA.forEach(p=>(p.skuCups||[]).forEach(s=>{const marks=skuMarks(p,s),pend=skuPending(p,s);if(marks.length||pend.length||(s.suspects||[]).length)list.push({p,s,marks,pend,key:skuKey(p,s)})}));
  const todo=list.filter(x=>x.pend.length);
  $('#marksCount').textContent=`${todo.length} 个单品待确认`;
  $$('#marksFilter [data-mf]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mf===marksFilter));
  const show=(marksFilter==='todo'?todo:list).sort((a,b)=>b.pend.length-a.pend.length||b.p.launch.localeCompare(a.p.launch));
  const user=k=>Array.isArray(store.marks[k])||(store.marksOk[k]||[]).length;
  $('#marksBox').innerHTML=show.length?show.map(x=>`<div class="mk" data-key="${esc(x.key)}"><h4>${esc(x.s.name)} <small>${esc(x.p.name)} · ${dateCN(x.s.launch||x.p.launch)}${x.s.delistDay?` · 第 ${x.s.delistDay} 天下架`:''}${user(x.key)?' · 改过':''}</small>${user(x.key)?`<button class="btn sm ghost" type="button" data-mreset style="margin-left:auto">恢复默认</button>`:''}</h4><ul>
    ${x.marks.map((m,i)=>`<li><span class="t ${esc(m.type)}">${MARK_TYPE[m.type]||esc(m.type)}</span><b>第 ${m.from}${m.to>m.from?'–'+m.to:''} 天</b><span class="n">${esc(m.note||'')}</span><button class="btn sm ghost" type="button" data-mdel="${i}">删掉</button></li>`).join('')}
    ${x.pend.map(m=>`<li><span class="t ${esc(m.type)}">疑似${MARK_TYPE[m.type]||''}</span><b>第 ${m.day} 天</b><span class="n">${esc(m.note||'')}</span><span style="margin-left:auto;display:flex;gap:4px"><button class="btn sm" type="button" data-madd="${m.day}" data-mt="stockout">断货</button><button class="btn sm" type="button" data-madd="${m.day}" data-mt="clearance">清货</button><button class="btn sm ghost" type="button" data-mok="${m.day}">正常</button></span></li>`).join('')}
    <li class="sub"><span>自己加：第</span><input class="small-inp num" type="number" min="1" max="60" data-mfrom aria-label="从第几天"><span>–</span><input class="small-inp num" type="number" min="1" max="60" data-mto aria-label="到第几天"><span>天</span><select class="selcell" data-mtype aria-label="类型"><option value="stockout">断货</option><option value="clearance">清货</option></select><button class="btn sm ghost" type="button" data-mnew>加上</button></li>
  </ul></div>`).join(''):`<p class="empty">${marksFilter==='todo'?'没有待确认的了':'没有异常日'}</p>`;
}
$('#marksFilter').addEventListener('click',e=>{const b=e.target.closest('[data-mf]');if(!b)return;marksFilter=b.dataset.mf;renderMarks()});
$('#marksBox').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const box=b.closest('[data-key]'),key=box.dataset.key,ref=skuFind(key);if(!ref)return;
  const cur=()=>store.marks[key]=skuMarks(ref.p,ref.s).map(m=>({...m}));
  if(b.dataset.mreset!=null){delete store.marks[key];delete store.marksOk[key]}
  else if(b.dataset.mdel!=null)cur().splice(+b.dataset.mdel,1);
  else if(b.dataset.madd!=null){const d=+b.dataset.madd,sus=(ref.s.suspects||[]).find(x=>x.day===d);cur().push({from:d,to:d,type:b.dataset.mt,note:'手动确认'+(sus?'：'+sus.note:'')})}
  else if(b.dataset.mok!=null){store.marksOk[key]=[...new Set([...(store.marksOk[key]||[]),+b.dataset.mok])]}
  else if(b.dataset.mnew!=null){const f=+box.querySelector('[data-mfrom]').value,t=+(box.querySelector('[data-mto]').value||f),L=ref.s.dailyCups.length;
    if(!Number.isInteger(f)||!Number.isInteger(t)||f<1||t<f||t>L){toast(`天数要在 1–${L} 之间，后面的不小于前面的`);return}
    cur().push({from:f,to:t,type:box.querySelector('[data-mtype]').value,note:'手动添加'})}
  else return;
  (store.marks[key]||[]).sort((a,b)=>a.from-b.from);save();renderMarks();renderAll(false);toast('已保存');
});

$('#libTbl').addEventListener('change',e=>{const el=e.target,id=el.dataset.id,k=el.dataset.ov;if(!id)return;
  const o=store.overrides[id]||{};if(k==='store'){const v=+el.value;if(v>0)o.store=Math.round(v);else delete o.store}else o[k]=el.value;store.overrides[id]=o;save();reload();toast('已保存')});
$('#libTbl').addEventListener('click',e=>{const id=e.target.dataset.del;if(!id)return;store.custom=store.custom.filter(c=>c.name+'|'+c.launch!==id);S.sel.delete(id);save();reload();toast('已删除')});
$('#addForm').onsubmit=e=>{e.preventDefault();
  const date=normDate($('#aDate').value);if(!date){$('#addMsg').textContent='上线日期不对。';return}
  const pts=[[1,'#a1'],[7,'#a7'],[14,'#a14'],[30,'#a30'],[60,'#a60']].map(([d,s])=>[d,+$(s).value]).filter(x=>x[1]>0);
  if(!pts.length){$('#addMsg').textContent='至少填一个累计 GMV。';return}
  for(let i=1;i<pts.length;i++)if(pts[i][1]<pts[i-1][1]){$('#addMsg').textContent='累计值要随天数变大。';return}
  const c={name:$('#aName').value.trim(),launch:date,level:$('#aLevel').value,tag:$('#aTag').value,price:+$('#aPrice').value||null,store:+$('#aStore').value||null,pts};
  if(DATA.some(p=>p.id===c.name+'|'+c.launch)){$('#addMsg').textContent='同名同日期的项目已经有了。';return}
  store.custom.push(c);save();reload();e.target.reset();$('#addMsg').textContent=`已加入「${c.name}」。`;
};

function renderHist(){
  const rows=DATA.filter(p=>p.src==='项目表'&&(p.t7||p.t30||p.t60)).sort((a,b)=>a.launch.localeCompare(b.launch));
  const cell=(t,n,p)=>{if(!t)return ['<td class="r">—</td><td class="r">—</td><td class="r">—</td>',null];
    const a=actualCum(p,n);if(a.ext)return [`<td class="r num">${fmtW(t)}</td><td class="r"><span class="est">没到</span></td><td class="r">—</td>`,null];
    const r=a.v/t,c=r>=1?'good':r>=0.85?'warn':'bad';
    return [`<td class="r num">${fmtW(t)}</td><td class="r num">${fmtW(a.v)}</td><td class="r"><span class="pill ${c}">${pct(r)}</span></td>`,r]};
  const R7=[],R30=[],R60=[];
  const body=rows.map(p=>{const [c7,r7]=cell(p.t7,7,p),[c30,r30]=cell(p.t30,30,p),[c60,r60]=cell(p.t60,60,p);
    if(r7!=null)R7.push(r7);if(r30!=null)R30.push(r30);if(r60!=null)R60.push(r60);
    return `<tr><td><b>${esc(p.name)}</b></td><td><span class="lv ${lvCls(p.level)}">${esc(lvText(p.level))}</span></td><td class="num">${dateCN(p.launch_real||p.launch)}</td>${c7}${c30}${c60}</tr>`}).join('');
  $('#histTbl').innerHTML=`<thead><tr><th>项目</th><th>级别</th><th>上线</th><th class="r">7 天目标</th><th class="r">实际</th><th class="r">达成</th><th class="r">30 天目标</th><th class="r">实际</th><th class="r">达成</th><th class="r">60 天目标</th><th class="r">实际</th><th class="r">达成</th></tr></thead><tbody>${body}</tbody>`;
  const med=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
  const k=(lab,a)=>{const m=med(a),hit=a.filter(x=>x>=1).length;return `<div><span>${lab}达成率中位数</span><b>${m==null?'—':Math.round(m*100)+'%'}</b><small>${a.length} 个项目，${hit} 个达成</small></div>`};
  $('#histKpi').innerHTML=k('7 天',R7)+k('30 天',R30)+k('60 天',R60);
  $('#histNotes').textContent='实际按单品口径（BI 新品日明细）；项目表的目标是按项目口径定的，招牌升级、乌龙、龙井、草莓等项目里含单品以外的销售，达成率只作参考。上线不满天数的显示「没到」。';
}

$('#impFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;const msg=$('#impMsg');
  if(typeof XLSX==='undefined'){msg.textContent='表格组件没加载出来，刷新再试。';return}
  try{
    const wb=XLSX.read(await f.arrayBuffer(),{cellDates:true}),ws=wb.Sheets[wb.SheetNames[0]];
    const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true}),H=rows[1]||[];
    const ci=n=>H.findIndex(h=>String(h||'').trim()===n);
    const miss=['产品名称','上线时间','饮品GMV','累计7日饮品GMV','目前累计饮品GMV'].filter(n=>ci(n)<0);
    if(miss.length){msg.textContent=`第 2 行表头里没有：${miss.join('、')}。要用《产品营销数据》导出表。`;return}
    const m=f.name.match(/(20\d\d)-(\d\d)-(\d\d)/);let asof;
    if(m){asof=new Date(+m[1],+m[2]-1,+m[3]);asof.setDate(asof.getDate()-1)}else{asof=new Date();asof.setDate(asof.getDate()-1)}
    const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const CP=[[1,'饮品GMV'],[7,'累计7日饮品GMV'],[14,'累计14日饮品GMV'],[21,'累计21日饮品GMV'],[28,'累计28日饮品GMV'],[30,'累计30日饮品GMV'],[35,'累计35日饮品GMV']];
    const num=v=>typeof v==='number'?v:(+String(v||'').replace(/,/g,'')||0);
    const old=Object.fromEntries(BUILTIN.projects.filter(p=>p.src==='项目表').map(p=>[p.name,p]));
    const out=[];let n=0;
    for(const r of rows.slice(2)){
      const name=r[ci('产品名称')];if(!name)continue;
      let ld=r[ci('上线时间')];ld=ld instanceof Date?ld:typeof ld==='number'?new Date(Math.round((ld-25569)*864e5)):new Date(String(ld).replace(/\//g,'-'));
      if(isNaN(ld))continue;const launch=iso(ld);
      // 有 BI 单品日数据的项目：曲线、门店、杯量以 BI 为准，只更新级别和目标。
      if(old[name]&&old[name].bi){out.push({...old[name],level:r[ci('对应级别')]||old[name].level,t60:num(r[ci('60日饮品GMV目标')])||old[name].t60||null,t7:num(r[ci('累计7日饮品GMV目标')])||old[name].t7||null,t30:num(r[ci('累计30日饮品GMV目标')])||old[name].t30||null});n++;continue}
      const p={name,launch,level:r[ci('对应级别')]||'未分级',tag:old[name]?old[name].tag:(/联名/.test(name)?'IP联名':/代言人/.test(name)?'代言人':'纯产品'),src:'项目表',
        t60:num(r[ci('60日饮品GMV目标')])||null,t7:num(r[ci('累计7日饮品GMV目标')])||null,t30:num(r[ci('累计30日饮品GMV目标')])||null,flags:[],store:old[name]?.store??null,storeNote:old[name]?.storeNote};
      let pts=CP.map(([d,c])=>[d,ci(c)>=0?num(r[ci(c)]):0]).filter(x=>x[1]>0);
      const cur=num(r[ci('目前累计饮品GMV')]),cd=Math.min(60,Math.round((asof-ld)/864e5)+1);
      if(cur>0&&!pts.some(x=>x[0]===cd))pts.push([cd,cur]);
      if(old[name]){p.daily=old[name].daily;p.price=old[name].price;p.skus=old[name].skus;p.skuCups=old[name].skuCups;p.flags=[...(old[name].flags||[])]}
      pts.sort((a,b)=>a[0]-b[0]);for(let i=1;i<pts.length;i++)if(pts[i][1]<pts[i-1][1])pts[i][1]=pts[i-1][1];
      p.pts=pts;if(p.pts.length){out.push(p);n++}
    }
    if(!n){msg.textContent='没读到有效的项目行。';return}
    const names=new Set(out.map(p=>p.name)),rest=BUILTIN.projects.filter(p=>!names.has(p.name)&&p.src!=='项目表');
    store.imported={asof:BUILTIN.asof,network:BUILTIN.network,projects:[...out,...rest]};save();reload();
    msg.textContent=`读了 ${n} 个项目。有 BI 日数据的只更新了级别和目标，曲线仍以 BI 明细为准（截至 ${BUILTIN.asof}）。`;
  }catch(err){msg.textContent='读取失败：'+err.message}
  e.target.value='';
};
$('#resetEdits').onclick=()=>{store.overrides={};store.custom=[];store.marks={};store.marksOk={};save();reload();$('#resetMsg').textContent='已清除级别、类型、门店数修改、单品异常日确认和手动加的对标。'};
$('#resetImport').onclick=()=>{delete store.imported;save();reload();$('#resetMsg').textContent='已恢复内置数据。'};

function renderDataTab(){
  $$('.d-asof').forEach(e=>e.textContent=ASOF);
  $('#fixList').innerHTML=DATA.filter(p=>(p.flags||[]).length).map(p=>`<li><b>${esc(p.name)}</b>：${p.flags.map(esc).join('；')}</li>`).join('')||'<li>暂无</li>';
}
