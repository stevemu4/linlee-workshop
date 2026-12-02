/* ===== story.js：目标页「一页看懂」——一句话结论、带标注的日销图、分步公式（可以一步步播放） =====
   数字全部来自 core.js 的 storyData()，这里只管画和动。 */
const reduceMotion=()=>!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const STORY={data:null,stage:null,active:null,anim:0,timer:0,playing:false};

function storyEnds(R){
  try{return typeof matBatchEnds==='function'?matBatchEnds(mpSanitizePlan(M.plan).cuts,R.N).ends:[]}catch(e){return []}
}
function renderStory(R){
  const card=$('#storyCard'),st=storyData(R,storyEnds(R));
  storyStop();STORY.data=st;
  if(!st){card.hidden=true;return}
  card.hidden=false;
  $('#storyHead').textContent=`${st.N} 天目标怎么来的`;
  $('#storySub').textContent='口径：'+st.sub;
  $('#storyEq').innerHTML=st.eq.map((e,i)=>`<div class="eq-g${e.total?' total':i===0?' src':''}">${e.op?`<span class="eq-o">${esc(e.op)}</span>`:''}<div class="eq-t"><span class="k">${esc(e.k)}</span><span class="v num">${esc(e.v)}<small>${esc(e.u)}</small></span>${e.d?`<span class="d">${esc(e.d)}</span>`:''}</div></div>`).join('');
  $('#storyNote').textContent=st.eqNote;
  $('#storyStepsTitle').textContent=st.kind==='sku'?'从参考期实际到本次目标':'从稳态到本次目标';
  const note=$('#storyCoverageNote'),cov=st.coverage;
  note.hidden=!cov;
  if(cov){
    const scope=cov.approx?'部分参考门店数为估算。':'';
    note.textContent=`参考期第 ${cov.lowest.d} 天动销占比最低（${pct(cov.lowest.v)}）。细线为单品，粗线为均值。目标 100%，底线 98%。${scope}`;
  }
  STORY.stage=st.stageCount-1;STORY.active=st.steps.length; // 默认：全部展开、停在最终
  renderStorySteps();storyLegend(st);storyCaption();drawStory(STORY.stage);
}
// 图上面那句话：现在图里画的是什么
function storyCaption(){
  const st=STORY.data,el=$('#storyCap');if(!st||!el)return;
  const i=STORY.active,done=i>=st.steps.length,s=done?null:st.steps[i];
  el.innerHTML=done?`<b>每日目标</b>${st.N} 天合计 ${fmtI(st.final.cups)} 杯`
    :`<b>第 ${i+1} 步 · ${esc(s.label)}</b>累计 ${fmtI(s.total)} 杯`;
}

/* ---------- 分步公式 ---------- */
function stepValueText(s){
  if(s.key==='raw'||s.key==='steady')return `${wan1(s.value)} 万杯`;
  if(s.key==='wd'&&Math.abs(s.value)<.5)return '±0 杯';
  return `${signW(s.value)} 万杯`;
}
function renderStorySteps(){
  const st=STORY.data;if(!st)return;
  const list=$('#storySteps'),focused=list.contains(document.activeElement)?document.activeElement.closest('li'):null;
  const max=Math.max(...st.steps.map(s=>Math.max(s.total,s.total-s.value)),st.final.cups,1);
  const bar=(a,b,cls)=>{const l=Math.min(a,b)/max*100,w=Math.max(.6,Math.abs(b-a)/max*100);return `<span class="wf"><i class="${cls}" style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%"></i></span>`};
  const rows=st.steps.map((s,i)=>{
    const from=i?st.steps[i-1].total:0,cls=i===0||s.key==='steady'||s.key==='bonus'?'base':s.value>=0?'up':'down';
    const state=i<STORY.active?'on':i===STORY.active?'cur':'off';
    return `<li class="st ${state}" data-step="${i}"><button type="button" class="st-b" aria-pressed="${state==='cur'}">
      <span class="st-n num">${i+1}</span><span class="st-t"><b>${esc(s.label)}</b><small>${esc(s.detail)}</small></span>
      <span class="st-v num" data-v="${i}">${stepValueText(s)}</span></button>${bar(from,s.total,cls)}</li>`;
  }).join('');
  const done=STORY.active>=st.steps.length;
  list.innerHTML=rows+`<li class="st total ${done?'on':'off'}" data-total><button type="button" class="st-b" aria-pressed="${done}"><span class="st-n">=</span><span class="st-t"><b>${st.N} 天目标</b><small>${done?'所有步骤已计入':'看全貌'}</small></span><span class="st-v num"><b>${fmtW(st.final.gmv)}</b></span></button>${bar(0,st.final.cups,'tot')}</li>`;
  if(focused)list.querySelector(focused.hasAttribute('data-total')?'[data-total] button':`[data-step="${focused.dataset.step}"] button`)?.focus({preventScroll:true});
}
$('#storySteps').addEventListener('click',e=>{
  if(!STORY.data)return;
  // 黄色的「目标」那一行：回到全貌；再点一次当前这一步也回到全貌
  if(e.target.closest('[data-total]')){storyStop();storyFinish();return}
  const li=e.target.closest('[data-step]');if(!li)return;
  storyStop();const i=+li.dataset.step;
  if(i===STORY.active){storyFinish();return}
  storyGo(i);
});
// 走到第 i 步：图动到这一步的阶段，这一步的数滚出来
function storyGo(i){
  const st=STORY.data;if(!st)return;
  const s=st.steps[i],from=STORY.stage;
  STORY.active=i;renderStorySteps();storyCaption();
  storyAnimate(from,s.stage);
  const el=$(`#storySteps [data-v="${i}"]`);if(el&&!reduceMotion())countUp(el,s);
}
function countUp(el,s){
  const t0=performance.now(),dur=650,fin=stepValueText(s);
  if(/±0/.test(fin))return;
  const tick=now=>{const k=Math.min(1,(now-t0)/dur),v=s.value*(1-Math.pow(1-k,3));
    el.textContent=s.key==='raw'||s.key==='steady'?`${wan1(v)} 万杯`:`${signW(v)} 万杯`;if(k<1)requestAnimationFrame(tick);else el.textContent=fin};
  requestAnimationFrame(tick);
}
function storyStop(){
  clearTimeout(STORY.timer);cancelAnimationFrame(STORY.anim);STORY.anim=0;STORY.playing=false;
  $('#storyPlay').textContent='▶ 一步步看';
}
$('#storyPlay').onclick=()=>{
  const st=STORY.data;if(!st)return;
  if(STORY.playing){storyStop();storyFinish();return}
  storyStop();
  STORY.playing=true;$('#storyPlay').textContent='■ 停';
  STORY.active=0;STORY.stage=0;renderStorySteps();storyCaption();drawStory(0);
  let i=0;
  const next=()=>{
    if(!STORY.playing)return;
    if(i<st.steps.length){storyGo(i);i++;STORY.timer=setTimeout(next,i===1?1500:1900);return}
    storyFinish();
  };
  STORY.timer=setTimeout(next,300);
};
function storyFinish(){
  const st=STORY.data;if(!st)return;
  STORY.playing=false;STORY.active=st.steps.length;renderStorySteps();storyCaption();storyAnimate(STORY.stage,st.stageCount-1);
  $('#storyPlay').textContent='▶ 一步步看';
}

/* ---------- 日销图：叠起来的面积 + 标注 ---------- */
function storyAnimate(a,b){
  cancelAnimationFrame(STORY.anim);STORY.anim=0;
  if(reduceMotion()||a===b||a==null){STORY.stage=b;drawStory(b);return}
  const t0=performance.now(),dur=750;
  const tick=now=>{
    const k=Math.min(1,(now-t0)/dur),e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
    STORY.stage=k===1?b:a+(b-a)*e;drawStory(STORY.stage);
    STORY.anim=k<1?requestAnimationFrame(tick):0;
  };
  STORY.anim=requestAnimationFrame(tick);
}
// 第 s 阶段（可以是小数）每层每天的值
function layerAt(L,s){
  const a=Math.floor(s),b=Math.min(L.stages.length-1,a+1),k=s-a,A=L.stages[a],B=L.stages[b];
  const mix=(x,y)=>x.map((v,i)=>v+(y[i]-v)*k);
  return {solid:mix(A.solid,B.solid),ext:mix(A.ext,B.ext)};
}
// 颜色按来源：参考实际 / 在售补回 / 断货补回 / 下架补卖；曲线法：稳态 / 红利
const SRC_COLOR={scl:'var(--viz-forecast)',sale:'var(--viz-bench-1)',fix:'var(--viz-bench-3)',ext:'var(--viz-bench-2)',steady:'var(--viz-bench-1)',bonus:'var(--viz-bench-2)'};
const srcColor=k=>SRC_COLOR[k]||'var(--faint)';
function drawStory(s){
  const st=STORY.data,box=$('#storyChart');if(!st||!box)return;
  const N=st.N,W=Math.max(280,box.clientWidth),narrow=W<520,cov=st.coverage;
  const ml=narrow?40:46,mr=narrow?10:16,mt=narrow?50:56,mainH=narrow?220:250;
  const right=W-mr,bottom=mt+mainH,iw=right-ml,ih=mainH;
  const covTop=bottom+58,covH=cov?(narrow?72:92):0,covBottom=covTop+covH;
  const stripTop=(cov?covBottom+16:bottom+38),stripH=st.batches.length>1?26:0,Ht=stripTop+stripH+(stripH?4:0);
  // 每层当前阶段的值；负数（清货日按参照补后比实际低）并到上一层，画面不打结
  const layers=st.layers.map(L=>({key:L.key,name:L.name,v:layerAt(L,s).solid}));
  for(let i=layers.length-1;i>0;i--)layers[i].v.forEach((v,t)=>{if(v<0){layers[i-1].v[t]+=v;layers[i].v[t]=0}});
  const peak=Math.max(1,...st.layers[0].stages.map((_,k)=>Math.max(...Array.from({length:N},(_,t)=>st.layers.reduce((x,L)=>x+Math.max(0,L.stages[k].solid[t]),0)))),...(st.ghost||[]));
  const step=niceStep(peak/4),ymax=Math.ceil(peak*1.04/step)*step;
  const x=t=>N===1?ml+iw/2:ml+(t-1)/(N-1)*iw,y=v=>bottom-v/ymax*ih;
  const area=(lo,hi)=>{let d='';for(let t=1;t<=N;t++)d+=`${t>1?'L':'M'}${x(t).toFixed(1)},${y(hi[t-1]).toFixed(1)}`;for(let t=N;t>=1;t--)d+=`L${x(t).toFixed(1)},${y(lo[t-1]).toFixed(1)}`;return d+'Z'};
  const line=(arr,yy=y)=>arr.map((v,i)=>v==null?'':`${i&&arr[i-1]!=null?'L':'M'}${x(i+1).toFixed(1)},${yy(v).toFixed(1)}`).join('');
  let base=new Array(N).fill(0),areas='';
  const defs=`<pattern id="shExt" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)"><rect width="7" height="7" style="fill:${srcColor('ext')}" opacity=".18"/><rect width="3" height="7" style="fill:${srcColor('ext')}" opacity=".75"/></pattern>`;
  layers.forEach(l=>{
    const c=srcColor(l.key),top=base.map((v,t)=>v+Math.max(0,l.v[t]));
    if(top.some((v,t)=>v-base[t]>.5)){
      areas+=`<path d="${area(base,top)}" ${l.key==='ext'?'fill="url(#shExt)"':`style="fill:${c}" opacity="${l.key==='scl'?.38:.55}"`}/>`;
      areas+=`<path d="${line(top)}" fill="none" style="stroke:${c}" stroke-width="${l.key==='scl'?1.4:1.6}"/>`;
    }
    base=top;
  });
  const total=base;
  let grid='';for(let v=0;v<=ymax+step*.01;v+=step)grid+=`<line x1="${ml}" x2="${right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${ml-6}" y="${(y(v)+4).toFixed(1)}" text-anchor="end">${v>=1e4?(v/1e4).toLocaleString('zh-CN',{maximumFractionDigits:1})+'万':fmtI(v)}</text>`;
  const tickDays=[...new Set([1,7,14,30,60,N].filter(d=>d<=N))].sort((a,b)=>a-b),kept=[];
  for(const d of tickDays)if(!kept.length||x(d)-x(kept.at(-1))>=(narrow?34:44)||d===N){if(d===N&&kept.length&&x(N)-x(kept.at(-1))<(narrow?34:44))kept.pop();kept.push(d)}
  const xt=kept.map(d=>`<text class="ax" x="${x(d).toFixed(1)}" y="${bottom+15}" text-anchor="middle">D${d}</text>${st.launch?`<text class="ax faint" x="${x(d).toFixed(1)}" y="${bottom+28}" text-anchor="middle">${d===1&&st.launchWeek?st.launchWeek:st.dateOf(d)}</text>`:''}`).join('');
  const half=N>1?iw/(N-1)/2:6;
  // 参考期断货、清货：浅色竖条，字放顶上
  const marks=st.marks.map(m=>`<g class="sm-mark"><title>${esc(m.label)}：第 ${m.from}${m.to>m.from?'–'+m.to:''} 天</title><rect x="${(x(m.from)-half).toFixed(1)}" y="${mt}" width="${(x(m.to)-x(m.from)+2*half).toFixed(1)}" height="${ih}" class="${m.type==='clearance'?'clr':'out'}"/></g>`).join('');
  const markLabels=[];st.marks.forEach(m=>{const k=m.type==='clearance'?'清货':'断货';const last=markLabels.at(-1);if(last&&last.k===k&&m.from-last.to<=4){last.to=m.to;return}markLabels.push({k,from:m.from,to:m.to})});
  const markText=markLabels.filter(m=>x(m.to)-x(m.from)+2*half>=30).map(m=>`<text class="sm-mt" x="${((x(m.from)+x(m.to))/2).toFixed(1)}" y="${mt+13}" text-anchor="middle">参考期${m.k}</text>`).join('');
  // 节假日：底部小旗
  // 今年的优先；挨得近就放第二行，再挤就不标
  const hol=[];[...st.holidays].sort((a,b)=>(a.kind==='now'?0:1)-(b.kind==='now'?0:1)).forEach(h=>{for(const row of [0,1]){if(!hol.some(o=>o.row===row&&Math.abs(x(o.day)-x(h.day))<58)){hol.push({...h,row});return}}});
  const holSvg=hol.map(h=>{const ty=bottom-19-h.row*15;return `<g class="sm-hol ${h.kind}"><title>${esc(h.label)} ${h.date}（第 ${h.day} 天）</title><line x1="${x(h.day).toFixed(1)}" x2="${x(h.day).toFixed(1)}" y1="${ty+3}" y2="${bottom}"/><text x="${x(h.day).toFixed(1)}" y="${ty}" text-anchor="middle">${esc(h.label)}</text></g>`}).join('');
  // 下架 / 外推：竖线 + 说明
  const cw=11.2,wrapTo=(text,n)=>{const out=[];let q=String(text);while(q.length>n){out.push(q.slice(0,n));q=q.slice(n)}if(q)out.push(q);return out};
  const ev=st.events.map(e=>{const xx=x(e.day)-half,spaceR=right-xx-8,spaceL=xx-ml-8,left=spaceL>spaceR;
    const n=Math.max(6,Math.floor((left?spaceL:spaceR)/cw)),lines=[e.label,e.how].flatMap(q=>wrapTo(q,n)).slice(0,6);
    return `<g class="sm-ev"><line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${mt}" y2="${bottom}"/><text x="${(left?xx-6:xx+6).toFixed(1)}" y="${mt+30}" text-anchor="${left?'end':'start'}">${lines.map((q,i)=>`<tspan x="${(left?xx-6:xx+6).toFixed(1)}" dy="${i?14:0}">${esc(q)}</tspan>`).join('')}</text></g>`}).join('');
  // 里程碑：只在最后阶段显示
  const fin=s>=st.stageCount-1-1e-6,pills=[],pw=narrow?70:86;
  const rank=d=>d===N?0:d===7?1:d===30?2:d===1?3:4;
  [...st.milestones].sort((a,b)=>rank(a.day)-rank(b.day)).forEach(m=>{const cx=Math.max(ml+pw/2-6,Math.min(right-pw/2,x(m.day)));if(pills.some(p=>Math.abs(p.cx-cx)<pw+4))return;pills.push({...m,cx})});
  const pillSvg=pills.map(m=>`<g class="sm-pill${fin?'':' hide'}"><line x1="${x(m.day).toFixed(1)}" x2="${x(m.day).toFixed(1)}" y1="${mt-6}" y2="${y(total[m.day-1]).toFixed(1)}"/><circle cx="${x(m.day).toFixed(1)}" cy="${y(total[m.day-1]).toFixed(1)}" r="3.2"/><rect x="${(m.cx-pw/2).toFixed(1)}" y="${mt-46}" width="${pw}" height="38" rx="7"/><text x="${m.cx.toFixed(1)}" y="${mt-31}" text-anchor="middle" class="pl">${m.label.replace(/ /g,'')} ${pct(m.share)}</text><text x="${m.cx.toFixed(1)}" y="${mt-15}" text-anchor="middle" class="pv">${wan1(m.cups)}万杯</text></g>`).join('');
  // 动销店数占参考门店数的比例，与本次 100% 目标、98% 底线对照。
  let covSvg='';
  if(cov){
    const seen=cov.lines.flatMap(c=>c.v).filter(v=>v!=null);
    const lo=Math.max(0,Math.min(.8,Math.floor((Math.min(1,...seen)-.03)*10)/10)),hi=Math.max(1.05,Math.max(...seen)+.04);
    const yc=v=>covBottom-(v-lo)/(hi-lo)*covH;
    const low=cov.lowest;
    covSvg=`<g class="sm-cov"><text class="ct" x="${ml}" y="${covTop-12}">参考期动销门店占比</text>`+
      `<line class="cb" x1="${ml}" x2="${right}" y1="${covBottom}" y2="${covBottom}"/>`+
      cov.lines.map(c=>`<path class="cl" d="${line(c.v,yc)}"><title>${esc(c.name)}</title></path>`).join('')+
      `<path class="ca" d="${line(cov.avg,yc)}"/>`+
      `<line class="cf" x1="${ml}" x2="${right}" y1="${yc(cov.floor).toFixed(1)}" y2="${yc(cov.floor).toFixed(1)}"/>`+
      `<line class="cm" x1="${ml}" x2="${right}" y1="${yc(1).toFixed(1)}" y2="${yc(1).toFixed(1)}"/>`+
      `<text class="ax" x="${ml-6}" y="${(yc(1)+4).toFixed(1)}" text-anchor="end">100%</text><text class="ax" x="${ml-6}" y="${(covBottom+3).toFixed(1)}" text-anchor="end">${Math.round(lo*100)}%</text>`+
      `<circle class="cd" cx="${x(low.d).toFixed(1)}" cy="${yc(low.v).toFixed(1)}" r="3"/></g>`;
  }
  // 分批
  const strip=stripH?st.batches.map((b,i)=>{const x1=b.from===1?ml:x(b.from)-half,x2=b.to===N?right:x(b.to)+half,w=x2-x1,y0=stripTop;
    const full=`第${b.i}批 D${b.from}–${b.to} · 每店${fmtI(b.perStore)}杯`,mid=`第${b.i}批 每店${fmtI(b.perStore)}杯`,short=`${fmtI(b.perStore)}杯/店`;
    const q=w>=full.length*11.5?full:w>=mid.length*11?mid:w>=short.length*9?short:'';
    return `<g class="sm-b b${i%2}"><title>${full}</title><rect x="${(x1+1).toFixed(1)}" y="${y0}" width="${Math.max(2,w-2).toFixed(1)}" height="${stripH-4}" rx="5"/><text x="${(x1+w/2).toFixed(1)}" y="${y0+15}" text-anchor="middle">${q}</text></g>`}).join(''):'';
  const ghost=st.ghost?`<path class="sm-ghost" d="${line(st.ghost)}" fill="none"/>`:'';
  box.innerHTML=`<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${esc(st.head)}"><defs>${defs}</defs><g class="grid">${grid}</g>${marks}${areas}${ghost}${markText}${holSvg}${ev}${pillSvg}${xt}${covSvg}${strip}</svg>`;
}
function storyLegend(st){
  $('#storyLegend').innerHTML=st.layers.filter(l=>l.stages.at(-1).solid.some(v=>v>.5)).map(l=>`<span><i class="${l.key==='ext'?'hatch':''}" style="${l.key==='ext'?'':`background:${srcColor(l.key)}`}"></i>${esc(l.name)}</span>`).join('')+
    (st.ghost?`<span><i class="dash"></i>${st.ghostLabel}</span>`:'')+(st.marks.length?`<span><i class="out"></i>参考期断货 / 清货</span>`:'');
}
let storyWidth=0;
new ResizeObserver(en=>{const w=Math.round(en[0].contentRect.width);if(w>0&&w!==storyWidth){storyWidth=w;if(STORY.data&&!STORY.anim)drawStory(STORY.stage)}}).observe($('#storyChart'));
