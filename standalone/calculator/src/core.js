/* ===== core.js：数据、模型、目标计算。纯函数，不碰页面，测试直接加载这个文件。 ===== */
const LEVELS=['S','A','B','未分级'], TAGS=['IP联名','跨界联名','代言人','纯产品'];
const NOPTS=[1,3,7,14,21,30,60];
const WEEK=['','周一','周二','周三','周四','周五','周六','周日'];
const NETWORK_STORES=(BUILTIN.network&&BUILTIN.network.stores7)||1775;

/* ---------- 格式 ---------- */
const fmtW=(v,d=1)=>v==null||!Number.isFinite(v)?'—':(v/1e4).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d})+'万';
const fmtI=v=>v==null||!Number.isFinite(v)?'—':Math.round(v).toLocaleString('zh-CN');
const fmt2=v=>v==null||!Number.isFinite(v)?'—':v.toFixed(2);
const fmt1=v=>v==null||!Number.isFinite(v)?'—':v.toFixed(1);
const pct=v=>v==null||!Number.isFinite(v)?'—':(v*100).toFixed(0)+'%';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lvCls=l=>l==='S'?'S':l==='A'?'A':l==='B'?'B':'x';
const lvText=l=>l==='未分级'||!l?'—':l;

/* ---------- 日期：一律 YYYY-MM-DD，按 UTC 日计算，避免时区漂移 ---------- */
function parseDate(value){
  const m=String(value??'').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if(!m)return null;
  const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
  return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3]?d:null;
}
const isoOf=d=>d.toISOString().slice(0,10);
const normDate=v=>{const d=parseDate(v);return d?isoOf(d):null};
const addDays=(iso,n)=>{const d=parseDate(iso);return d&&Number.isFinite(n)?isoOf(new Date(+d+n*864e5)):null};
const diffDays=(a,b)=>{const x=parseDate(a),y=parseDate(b);return x&&y?Math.round((x-y)/864e5):null};
const weekOf=iso=>{const d=parseDate(iso);return d?['周日','周一','周二','周三','周四','周五','周六'][d.getUTCDay()]:''};
const md=iso=>{const d=parseDate(iso);return d?`${d.getUTCMonth()+1}/${d.getUTCDate()}`:'待补'};
const dateCN=iso=>{const d=parseDate(iso);return d?`${d.getUTCFullYear()}/${d.getUTCMonth()+1}/${d.getUTCDate()}`:'—'};
const todayCN=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

/* ---------- 对标库 ---------- */
let DATA=[],ASOF='';
function buildData(){
  const base=store.imported||BUILTIN;
  ASOF=base.asof;
  const list=base.projects.map(p=>({...p}));
  (store.custom||[]).forEach(c=>list.push({...c,src:'手动添加',flags:[]}));
  list.forEach(p=>{
    p.id=p.name+'|'+p.launch;
    const o=(store.overrides||{})[p.id]||{};
    if(o.level)p.level=o.level;
    if(o.tag)p.tag=o.tag;
    p.storeEdited=o.store!=null;
    p.store=o.store!=null?o.store:(p.store??null);
    p.pts=p.pts.slice().sort((a,b)=>a[0]-b[0]);
    p.fit=fit(p.pts);
    p.maxDay=p.pts[p.pts.length-1][0];
    p.dcum=p.daily?cumArr(p.daily):null;
    p.year=p.launch.slice(0,4);
  });
  list.sort((a,b)=>b.launch.localeCompare(a.launch));
  DATA=list;
}
function cumArr(a){let s=0;return a.map(x=>s+=x)}

/* ---------- 模型 ---------- */
// 日 GMV g(t)=P·e^{k(t-1)}+B；累计 C(n)=P(1-q^n)/(1-q)+B·n，q=e^k
function cumF(f,n){const q=Math.exp(f.k);return f.P*(1-Math.pow(q,n))/(1-q)+f.B*n}
function dayF(f,t){return f.P*Math.exp(f.k*(t-1))+f.B}
function fit(pts){
  if(pts.length===1){const [n,y]=pts[0],k=-.15;return {err:0,P:y/(-Math.expm1(k*n)/-Math.expm1(k)),k,B:0,maxErr:0}}
  let best=null;
  for(let i=1;i<=420;i++){
    const k=-i*0.0015,q=Math.exp(k);
    let s11=0,s12=0,s22=0,r1=0,r2=0;const A=[];
    for(const [n,y] of pts){if(!y)continue;const a=(1-Math.pow(q,n))/(1-q)/y,b=n/y;A.push([a,b]);s11+=a*a;s12+=a*b;s22+=b*b;r1+=a;r2+=b}
    const det=s11*s22-s12*s12;if(Math.abs(det)<s11*s22*1e-12)continue;
    let P=(r1*s22-r2*s12)/det,B=(s11*r2-s12*r1)/det;
    if(B<0){B=0;P=r1/s11}if(P<0){P=0;B=r2/s22}
    let err=0;for(const [a,b] of A)err+=(P*a+B*b-1)**2;
    if(!best||err<best.err)best={err,P,k,B};
  }
  if(!best){const [n,y]=pts[pts.length-1];const k=-0.15,q=Math.exp(k);best={err:0,P:y/((1-Math.pow(q,n))/(1-q)),k,B:0}}
  let maxe=0;for(const [n,y] of pts){if(y)maxe=Math.max(maxe,Math.abs(cumF(best,n)/y-1))}
  best.maxErr=maxe;return best;
}
// 形状：有日曲线用日曲线累计，否则用拟合曲线
function shape(p,n){
  if(n<=0)return 0;
  if(p.dcum){const L=p.dcum.length;if(n<=L)return p.dcum[n-1];if(L)return p.dcum[L-1]+cumF(p.fit,n)-cumF(p.fit,L)}
  return cumF(p.fit,n);
}
function actualCum(p,N){
  const pts=p.pts;const hit=pts.find(x=>x[0]===N);if(hit)return {v:hit[1],ext:false};
  if(N<pts[0][0])return {v:pts[0][1]*shape(p,N)/shape(p,pts[0][0]),ext:false};
  if(N>p.maxDay){const [l,y]=pts[pts.length-1];return {v:y*cumF(p.fit,N)/cumF(p.fit,l),ext:true}}
  let l=pts[0],r=pts[pts.length-1];
  for(let i=0;i<pts.length-1;i++){if(pts[i][0]<N&&pts[i+1][0]>N){l=pts[i];r=pts[i+1];break}}
  const sl=shape(p,l[0]),sr=shape(p,r[0]),sn=shape(p,N);
  const t=sr>sl?(sn-sl)/(sr-sl):(N-l[0])/(r[0]-l[0]);
  return {v:l[1]+(r[1]-l[1])*t,ext:false};
}

/* ---------- 星期、全国门店 ---------- */
const NET=BUILTIN.network||{};
const WDF=Array.isArray(NET.weekday)&&NET.weekday.length===7?NET.weekday:null; // 周一..周日 相对系数
const wdIdx=iso=>{const d=parseDate(iso);return d?(d.getUTCDay()+6)%7:null};
function netStoresOn(iso){if(!NET.start||!Array.isArray(NET.stores))return null;const i=diffDays(iso,NET.start);return i!=null&&i>=0&&i<NET.stores.length?NET.stores[i]:null}
function wdOn(){return !!(S.weekdayAdj!==false&&WDF&&normDate(S.launch))}
// 第 t 天从历史星期挪到本次星期的系数
function wdDay(histLaunch,t){if(!wdOn())return 1;const h=wdIdx(histLaunch),n=wdIdx(S.launch);return h==null||n==null?1:WDF[(n+t-1)%7]/WDF[(h+t-1)%7]}
// 项目口径：前 N 天按日 GMV 加权的星期系数
const wdCache=new Map();
function wdAdj(p,N){
  if(!wdOn()||!p.daily||!p.daily.length)return 1;
  const key=p.id+'|'+N+'|'+S.launch;if(wdCache.has(key))return wdCache.get(key);
  const h=p.launch_real||p.launch,L=p.daily.length;let a=0,b=0,ta=0,tb=0;
  for(let t=1;t<=Math.min(60,L);t++){const v=p.daily[t-1]||0,m=v*wdDay(h,t);ta+=m;tb+=v;if(t<=N){a+=m;b+=v}}
  // 星期只改每天怎么分，不改 60 天总量
  const f=b>0&&ta>0?a/b*tb/ta:1;wdCache.set(key,f);return f;
}

/* ---------- 按单品：BI 单品日杯量 → 本次产品 ---------- */
const skuKey=(p,s)=>p.id+'::'+s.name;
function skuFind(key){
  const i=String(key||'').indexOf('::');if(i<0)return null;
  const p=DATA.find(x=>x.id===key.slice(0,i)),s=p&&(p.skuCups||[]).find(x=>x.name===key.slice(i+2));
  return s?{p,s}:null;
}
const skuMarks=(p,s)=>{const m=(store.marks||{})[skuKey(p,s)];return Array.isArray(m)?m:(s.marks||[])};
// 还没确认的疑似异常日
function skuPending(p,s){
  const key=skuKey(p,s),ok=new Set(((store.marksOk||{})[key])||[]),m=new Set();
  skuMarks(p,s).forEach(x=>{for(let d=x.from;d<=x.to;d++)m.add(d)});
  return (s.suspects||[]).filter(x=>!m.has(x.day)&&!ok.has(x.day));
}
const skuDays=s=>s.delistDay?s.delistDay-1:s.dailyCups.length;
function skuPrice(s){const L=skuDays(s);let g=0,c=0;for(let i=0;i<L;i++){g+=s.dailyGmv[i]||0;c+=s.dailyCups[i]||0}return c>0?Math.round(g/c*100)/100:null}
// 默认延售参照：同项目里没下架、卖得最多的常规杯单品
function skuDefaultAnchor(p,s){
  if(!s.delistDay&&!(s.marks||[]).length)return '';
  const sib=(p.skuCups||[]).filter(x=>x!==s&&!x.delistDay&&x.cup!=='霸王杯');
  // 热饮优先参照同名冷饮（热粉芭乐葡萄奶 → 粉芭乐葡萄奶）
  const cold=/^热/.test(s.name)&&sib.find(x=>x.name===s.name.slice(1));if(cold)return skuKey(p,cold);
  sib.sort((a,b)=>b.dailyCups.reduce((x,y)=>x+y,0)-a.dailyCups.reduce((x,y)=>x+y,0));
  return sib.length?skuKey(p,sib[0]):'';
}
// 每天的杯量按当天全国营业门店折到本次动销门店（区域单品按首周动销门店）
function skuBase(p,s,H,stores){
  const L=Math.min(skuDays(s),H),v=new Array(H).fill(0),launch=s.launch||p.launch;
  const regional=s.scope&&s.scope!=='全国',regionBase=Math.max(1,...s.dailyStores.slice(0,7));
  for(let t=1;t<=L;t++){
    const base=regional?regionBase:(netStoresOn(addDays(launch,t-1))||p.store||NETWORK_STORES);
    v[t-1]=(s.dailyCups[t-1]||0)*stores/base;
  }
  return {v,L,launch};
}
// 用前 L 天拟合曲线补到 H 天，按最后 7 天对齐
function skuExtend(v,L,H){
  if(L>=H)return;if(L<1){v.fill(0);return}
  const pts=[];let c=0;for(let t=1;t<=L;t++){c+=v[t-1];pts.push([t,c])}
  const f=fit(pts),a=Math.max(1,L-6);let sa=0,sf=0;
  for(let t=a;t<=L;t++){sa+=v[t-1];sf+=dayF(f,t)}
  const k=sf>0?sa/sf:1;for(let t=L+1;t<=H;t++)v[t-1]=Math.max(0,dayF(f,t)*k);
}
const ratioOf=(own,anc,days)=>{let a=0,b=0;for(const t of days){a+=own[t-1];b+=anc[t-1]}return b>0?a/b:null};
function skuItem(prod,H,stores){
  const ref=skuFind(prod.ref);if(!ref)return null;
  const {p,s}=ref,base=skuBase(p,s,H,stores),L=base.L,notes=[];
  const marks=skuMarks(p,s),marked=new Set();
  marks.forEach(m=>{for(let d=Math.max(1,m.from);d<=Math.min(L,m.to);d++)marked.add(d)});
  const ar=prod.anchor&&prod.anchor!==prod.ref?skuFind(prod.anchor):null,anc=ar&&ar.p===p?ar:null;
  let av=null;if(anc){const b=skuBase(anc.p,anc.s,H,stores);av=b.v;skuExtend(av,b.L,H)}
  const actual=base.v.slice(),full=base.v.slice(),delisted=!!s.delistDay&&L<H;
  const lastDays=[];for(let t=Math.max(1,L-7);t<=L;t++)lastDays.push(t);
  const clean=[];for(let t=Math.min(5,L);t<=L;t++)if(!marked.has(t))clean.push(t);
  let ratioA=null,ratioF=null,fitFrom=null;
  if(av){ratioA=ratioOf(base.v,av,lastDays);ratioF=clean.length>=3?ratioOf(base.v,av,clean):ratioA}
  // 满可售：异常日按参照补（没有参照就用前后正常日插值）
  if(marked.size){
    if(av&&ratioF!=null){marked.forEach(t=>full[t-1]=av[t-1]*ratioF);notes.push(`满可售：${marks.map(m=>{const e=Math.min(m.to,L);return e>m.from?`第 ${m.from}–${e} 天`:`第 ${m.from} 天`}).join('、')}按 ${anc.s.name} × ${ratioF.toFixed(3)} 补`)}
    else{
      marked.forEach(t=>{let a=t-1,b=t+1;while(a>=1&&marked.has(a))a--;while(b<=L&&marked.has(b))b++;
        full[t-1]=a>=1&&b<=L?full[a-1]+(full[b-1]-full[a-1])*(t-a)/(b-a):a>=1?full[a-1]:b<=L?full[b-1]:0});
      notes.push(`满可售：异常日按前后正常日插值（没选延售参照）`);
    }
  }
  if(L<H){
    if(delisted&&av&&ratioA!=null){
      for(let t=L+1;t<=H;t++){actual[t-1]=av[t-1]*ratioA;full[t-1]=av[t-1]*(ratioF??ratioA)}
      notes.push(`第 ${s.delistDay} 天下架，之后按 ${anc.s.name} × ${ratioA.toFixed(3)} 延售（最后 ${lastDays.length} 天的比例）`);
    }else{
      skuExtend(actual,L,H);skuExtend(full,L,H);fitFrom=L+1;
      notes.push(delisted?`第 ${s.delistDay} 天下架，没选延售参照，之后按自身曲线外推`:`只有 ${L} 天数据，之后按曲线外推`);
    }
  }
  // 最后按星期挪：只改每天怎么分，不改 60 天总量
  if(wdOn())[actual,full].forEach(arr=>{let a=0,b=0;const r=arr.map((x,i)=>wdDay(base.launch,i+1));
    for(let t=1;t<=Math.min(60,H);t++){a+=arr[t-1];b+=arr[t-1]*r[t-1]}
    const c=b>0?a/b:1;for(let t=1;t<=H;t++)arr[t-1]*=r[t-1]*c});
  const price=Number.isFinite(prod.price)&&prod.price>0?prod.price:(skuPrice(s)||p.price||21);
  return {prod,p,s,anc,price,priceAuto:!(prod.price>0),L,obs:base.v.slice(0,L),marks,marked,ratioA,ratioF,fitFrom,notes,cumA:cumArr(actual),cumF:cumArr(full),actual,full};
}

// 一个产品可以合并几个单品（比如冷热算一款）：各单品分别折算、延售，再逐日相加
function skuProduct(prod,H,stores){
  const refs=[prod.ref,...(Array.isArray(prod.extra)?prod.extra:[])].filter((x,i,a)=>x&&a.indexOf(x)===i);
  const parts=refs.map((r,i)=>{const f=skuFind(r);return f?skuItem({...prod,ref:r,anchor:i?skuDefaultAnchor(f.p,f.s):prod.anchor,price:i||refs.length>1?null:prod.price},H,stores):null}).filter(Boolean);
  if(!parts.length||!skuFind(prod.ref))return null;
  if(parts.length===1)return {...parts[0],parts,prod};
  const sum=k=>parts[0][k].map((_,i)=>parts.reduce((s,x)=>s+x[k][i],0)),actual=sum('actual'),full=sum('full');
  const n=Math.min(60,H)-1,w=parts.reduce((s,x)=>s+x.cumA[n],0);
  const price=Number.isFinite(prod.price)&&prod.price>0?prod.price:(w>0?parts.reduce((s,x)=>s+x.price*x.cumA[n],0)/w:parts[0].price);
  const L=Math.max(...parts.map(x=>x.L)),obs=Array.from({length:L},(_,i)=>parts.reduce((s,x)=>s+(x.obs[i]||0),0));
  const ff=parts.map(x=>x.fitFrom).filter(x=>x!=null);
  return {...parts[0],prod,parts,price,priceAuto:!(prod.price>0),L,obs,actual,full,cumA:cumArr(actual),cumF:cumArr(full),fitFrom:ff.length?Math.min(...ff):null,ratioA:null,ratioF:null,anc:null,
    notes:[`合并 ${parts.map(x=>x.s.name).join(' + ')}`,...parts.flatMap(x=>x.notes.map(m=>`${x.s.name}：${m}`))]};
}

/* ---------- 目标测算 ---------- */
function methodName(m){return {actual:'对标实际值法',curve:'衰减曲线法',cups:'店日均杯量法',sku:'按单品'}[m]||m}
function calculationInputError(){
  const finite=(v,min)=>Number.isFinite(v)&&v>=min;
  if(!Number.isInteger(S.N)||S.N<1||S.N>90)return '测算天数要是 1–90 的整数。';
  if(!Number.isInteger(S.stores)||S.stores<1)return '门店总数要是大于 0 的整数。';
  if(!finite(S.rate,.01)||S.rate>100)return '参与率要在 0.01%–100% 之间。';
  if(Math.round(S.stores*S.rate/100)<1)return '折算后的动销门店不到 1 家，调一下门店数或参与率。';
  if(S.price!==null&&!finite(S.price,.01))return '杯均价要大于 0，留空就用对标均价。';
  if(!finite(S.adj,.01))return '人工系数要大于 0。';
  if(S.submitted!==null&&(!Number.isInteger(S.submitted)||S.submitted<1))return '提报 GMV 要是大于 0 的整数，留空就用模型值。';
  if(S.launch&&!parseDate(S.launch))return '上线日期无效，按 YYYY-MM-DD 填。';
  if(S.method==='sku'){
    for(const x of S.products||[]){
      if(!String(x.name||'').trim())return '产品要有名字。';
      if(x.price!=null&&!finite(x.price,.01))return `${x.name} 的杯均价要大于 0，留空就用参考单品的。`;
    }
    return '';
  }
  for(const p of DATA.filter(p=>S.sel.has(p.id)&&p.id!==S.back)){
    const w=S.weights[p.id]??1,price=S.benchPrices[p.id]??p.price??21;
    if(!Number.isFinite(w)||w<=0)return `${p.name} 的权重要大于 0。`;
    if(!finite(price,.01))return `${p.name} 的历史杯均价无效。`;
    if(p.store!=null&&(!Number.isInteger(p.store)||p.store<1))return `${p.name} 的门店数要是正整数。`;
  }
  return '';
}
function compute(){
  const invalid=message=>({error:message,method:S.method,N:S.N,rows:[],target:null,modelTarget:null});
  const inputError=calculationInputError();if(inputError)return invalid(inputError);
  const N=S.N,nowStores=Math.round(S.stores*S.rate/100),adj=S.adj/100;
  if(S.method==='sku')return computeSku(N,nowStores,adj);
  const sel=DATA.filter(p=>S.sel.has(p.id)&&p.id!==S.back);
  const rows=sel.map(p=>{
    const sc=(S.scale||S.method==='cups')&&p.store?nowStores/p.store:1;
    const a=actualCum(p,N),wd=wdAdj(p,N);
    return {p,sc,wd,act:a.v*wd,ext:a.ext,interpolated:!a.ext&&!p.pts.some(([n])=>n===N),curve:cumF(p.fit,N),noStore:S.scale&&!p.store,weight:S.weights[p.id]??1,benchPrice:S.benchPrices[p.id]||p.price||21,priceEstimated:!p.price&&!S.benchPrices[p.id]};
  });
  const weightSum=rows.reduce((s,r)=>s+r.weight,0);rows.forEach(r=>r.share=r.weight/weightSum);
  const priceKnown=rows.filter(r=>r.p.price||S.benchPrices[r.p.id]);
  const autoPrice=priceKnown.length?priceKnown.reduce((s,r)=>s+r.benchPrice,0)/priceKnown.length:21;
  const price=S.price||Math.round(autoPrice*100)/100;
  if(!Number.isFinite(price)||price<.01)return invalid('默认杯均价无效，手动填一个本次杯均价。');
  let A=null,C=null,comb=null;
  if(rows.length){
    A=rows.reduce((s,r)=>s+r.act*r.sc*r.share,0)*adj;
    const H=Math.max(60,N),meanDaily=[];
    for(let t=1;t<=H;t++)meanDaily.push(rows.reduce((s,r)=>s+dayF(r.p.fit,t)*r.sc*r.share,0)*adj); // 曲线法是平滑曲线，不挪星期
    const mc=cumArr(meanDaily),pts=[];for(let t=1;t<=H;t++)pts.push([t,mc[t-1]]);
    comb=fit(pts);C=cumF(comb,N);
  }
  const back=S.back?DATA.find(p=>p.id===S.back):null;
  const backAct=back?actualCum(back,N):null;
  const missingStores=rows.filter(r=>!r.p.store);
  const perStore=rows.length&&!missingStores.length?rows.reduce((s,r)=>s+r.act/r.benchPrice/r.p.store/N*r.share,0):null;
  const V=perStore==null?null:perStore*nowStores*N*price*adj;
  const modelTarget=S.method==='cups'?V:S.method==='actual'?A:C;
  if(modelTarget!=null&&(!Number.isFinite(modelTarget)||modelTarget<=0))return invalid('结果超出有效范围，检查一下金额、权重和系数。');
  return {method:S.method,scaleApplied:S.scale||S.method==='cups',N,nowStores,adj,rows,price,autoPrice,A,C,V,perStore,missingStores,comb,back,backAct,modelTarget,target:modelTarget==null?null:(S.submitted??modelTarget)};
}
function computeSku(N,nowStores,adj){
  const H=Math.max(60,N),prods=S.products||[];
  const items=prods.map(x=>skuProduct(x,H,nowStores)).filter(Boolean);
  const rows=items.map(it=>({p:it.p,sku:it.s,item:it,sc:1,wd:1,act:it.cumA[N-1]*it.price,full:it.cumF[N-1]*it.price,ext:it.fitFrom!=null&&N>=it.fitFrom,interpolated:false,noStore:false,weight:1,share:1,benchPrice:it.price,priceEstimated:false}));
  const cupsA=items.reduce((s,it)=>s+it.cumA[N-1],0)*adj,cupsF=items.reduce((s,it)=>s+it.cumF[N-1],0)*adj;
  const A=rows.reduce((s,r)=>s+r.act,0)*adj,F=rows.reduce((s,r)=>s+r.full,0)*adj;
  const price=cupsA>0?A/cupsA:21;
  const back=S.back?DATA.find(p=>p.id===S.back):null,backAct=back?actualCum(back,N):null;
  const modelTarget=rows.length&&A>0?A:null;
  return {method:'sku',scaleApplied:true,N,H,nowStores,adj,rows,items,missing:prods.filter(x=>x.ref&&!skuFind(x.ref)).length,unset:prods.filter(x=>!x.ref).length,price,autoPrice:price,A,C:null,V:null,perStore:null,missingStores:[],comb:null,back,backAct,
    modelTarget,target:modelTarget==null?null:(S.submitted??modelTarget),fullTarget:rows.length?F:null,fullCups:cupsF,modelCups:cupsA};
}
// 任意第 t 天的模型累计（当前算法）。
function chartForecastCum(R,t){
  if(t<=0)return 0;
  if(R.method==='sku')return R.items.reduce((s,it)=>s+it.cumA[Math.min(t,R.H)-1]*it.price,0)*R.adj;
  if(R.method==='curve')return cumF(R.comb,t);
  return R.rows.reduce((s,r)=>s+actualCum(r.p,t).v*wdAdj(r.p,t)*(R.method==='cups'?R.nowStores/r.p.store*R.price/r.benchPrice:r.sc)*r.share,0)*R.adj;
}
// 其他天数：同一条模型曲线 × 提报/模型比例；当前天数直接用提报值。
function targetAt(R,n){
  if(R.error||R.modelTarget==null||R.target==null)return null;
  return n===R.N?R.target:chartForecastCum(R,n)*R.target/R.modelTarget;
}
function horizonRows(R){
  if(R.error||!R.rows.length||R.modelTarget==null)return [];
  const list=[...new Set([...NOPTS,R.N])].sort((a,b)=>a-b);
  return list.map(N=>{const gmv=targetAt(R,N),cups=R.method==='sku'?R.items.reduce((s,it)=>s+it.cumA[N-1],0)*R.adj*R.target/R.modelTarget:gmv/R.price;return {N,gmv,cups,perStore:cups/R.nowStores/N,ext:R.method==='sku'?R.items.some(it=>it.fitFrom!=null&&N>=it.fitFrom):R.rows.some(r=>N>r.p.maxDay)}});
}

/* ---------- 推荐对标：按项目的级别、类型、上线月份 ---------- */
function recommendations(list,opts){
  const date=opts.date,horizon=opts.N,dateMs=Date.parse(date+'T00:00:00Z');
  return list.filter(p=>{
    const launch=p.launch_real||p.launch;
    return p.id!==opts.back&&launch<date&&Date.parse(launch+'T00:00:00Z')+(horizon-1)*864e5<dateMs&&p.maxDay>=horizon;
  }).map(p=>{
    const reasons=[];let score=0;
    if(opts.level&&p.level===opts.level){score+=8;reasons.push('同级别')}
    if(opts.tag&&p.tag===opts.tag){score+=6;reasons.push('同类型')}
    const diff=Math.abs(+date.slice(5,7)-+(p.launch_real||p.launch).slice(5,7)),m=Math.min(diff,12-diff);
    if(m<=1){score+=3-m;reasons.push(m?'相邻月份':'同月份')}
    if(p.store){score+=1}
    if((p.flags||[]).some(f=>/单品清单以外/.test(f))){score-=6;reasons.push('单品口径偏小')}
    if(p.fit.maxErr>0.1)reasons.push('曲线拟合偏差大');
    return {p,score,reasons};
  }).sort((a,b)=>b.score-a.score||(b.p.launch_real||b.p.launch).localeCompare(a.p.launch_real||a.p.launch)||a.p.id.localeCompare(b.p.id)).slice(0,opts.count);
}

/* ---------- 提醒（短句，给使用者看） ---------- */
function calculationWarnings(R){
  if(R.method==='sku')return skuWarnings(R);
  const {rows,N,A,C,back,backAct}=R,notes=[];
  if(S.method==='cups')notes.push('店日均杯量法假设改价不影响杯量。');
  const unknown=rows.filter(r=>r.priceEstimated);
  if(unknown.length)notes.push(`${unknown.map(r=>r.p.name).join('、')} 缺历史杯均价，按 21 元估。`);
  if((S.adj!==100||new Set(rows.map(r=>r.weight)).size>1)&&!S.adjustReason.trim())notes.push('调了权重或人工系数，记得写调整理由。');
  if(R.modelTarget!=null&&Math.abs(R.target-R.modelTarget)>.01&&!S.submissionReason.trim())notes.push('提报值和模型值不同，记得写提报理由。');
  const sizes=rows.map(r=>r.act),mn=Math.min(...sizes),mx=Math.max(...sizes);
  if(rows.length>1&&mx>mn*2.5)notes.push(`对标规模差 ${(mx/mn).toFixed(1)} 倍（${fmtW(mn)} ~ ${fmtW(mx)}），平均值参考性有限。`);
  if(A&&C&&Math.abs(A/C-1)>0.08)notes.push(`实际值法 ${fmtW(A)}、曲线法 ${fmtW(C)}，相差 ${pct(Math.abs(A/C-1))}，对标走势不太一致。`);
  const ext=rows.filter(r=>r.ext);if(ext.length)notes.push(`${ext.map(r=>`${r.p.name}（${r.p.maxDay} 天）`).join('、')} 数据不够 ${N} 天，按曲线外推。`);
  const bad=rows.filter(r=>r.p.fit.maxErr>0.1);if(bad.length)notes.push(`${bad.map(r=>r.p.name).join('、')} 曲线拟合偏差超过 10%，曲线法慎用。`);
  const ns=rows.filter(r=>r.noStore);if(S.scale&&ns.length)notes.push(`${ns.map(r=>r.p.name).join('、')} 没有门店数，按同规模算。`);
  if(backAct?.ext)notes.push(`${back.name} 数据没到 ${N} 天，对照值是外推的，不能当实际达成。`);
  if(rows.length===1)notes.push('只选了 1 个对标，建议选 2–3 个。');
  rows.forEach(r=>(r.p.flags||[]).forEach(f=>notes.push(`${r.p.name}：${f}`)));
  if(wdOn()&&R.method!=='curve')notes.push(`已按 ${weekOf(S.launch)}首发挪了星期（周末卖得多）；不想挪就关掉「按首发星期几调整」。`);
  return [...new Set(notes)];
}
function skuWarnings(R){
  const notes=[];
  if(R.missing)notes.push(`${R.missing} 个产品的参考单品在对标库里找不到了，没算进去。`);
  if(R.unset)notes.push(`${R.unset} 个产品还没选参考单品，没算进去。`);
  if(!R.items.length)return notes;
  notes.push('目标和备货按「实际可售」：历史断货、清货照实算。满可售只作参考。');
  if(wdOn())notes.push(`已按 ${weekOf(S.launch)}首发挪了星期。`);
  if(S.adj!==100&&!S.adjustReason.trim())notes.push('调了人工系数，记得写调整理由。');
  if(R.modelTarget!=null&&Math.abs(R.target-R.modelTarget)>.01&&!S.submissionReason.trim())notes.push('提报值和模型值不同，记得写提报理由。');
  R.items.forEach(it=>it.notes.forEach(n=>notes.push(`${it.prod.name}：${n}`)));
  R.items.forEach(it=>it.parts.forEach(x=>{if(x.s.cup==='霸王杯')notes.push(`${it.prod.name} 参考的是霸王杯，确认一下本次有没有这个杯型。`)}));
  R.items.flatMap(it=>it.parts).forEach(it=>{const sus=skuPending(it.p,it.s);if(sus.length)notes.push(`${it.s.name} 有 ${sus.length} 天疑似异常（第 ${sus.map(x=>x.day).join('、')} 天），去「对标库 → 单品异常日」确认。`)});
  if(R.backAct?.ext)notes.push(`${R.back.name} 数据没到 ${R.N} 天，对照值是外推的。`);
  return [...new Set(notes)];
}
// 拦截保存和导出的关键缺项
function blockingIssues(R){
  const out=[];
  if((S.adj!==100||new Set(R.rows.map(r=>r.weight)).size>1)&&!S.adjustReason.trim())out.push('写一下权重 / 人工调整理由');
  if(R.modelTarget!=null&&Math.abs(R.target-R.modelTarget)>.01&&!S.submissionReason.trim())out.push('写一下提报调整理由');
  return out;
}

function formulaText(R){
  if(R.error)return R.error;
  if(R.modelTarget==null)return '必要参数还没补齐。';
  if(R.method==='sku')return `按单品：每个产品取一个历史单品，第 t 天杯量 × 本次动销门店 ${R.nowStores} 家 ÷ 当天全国营业门店${wdOn()?`，再按星期系数从历史星期挪到本次（${weekOf(S.launch)}首发）`:''}，累加 ${R.N} 天 × 杯均价\n`+
    R.items.map(it=>`${it.prod.name}（参考 ${it.parts.map(x=>x.s.name).join(' + ')}）：实际可售 ${fmtI(it.cumA[R.N-1])} 杯，满可售 ${fmtI(it.cumF[R.N-1])} 杯 × ${it.price} 元${it.notes.length?'\n  '+it.notes.join('\n  '):''}`).join('\n')+
    `\n人工系数 ${R.adj}\n模型 GMV（实际可售）≈ ${fmtI(R.modelTarget)} 元，${fmtI(R.modelCups)} 杯；满可售参考 ≈ ${fmtI(R.fullTarget)} 元，${fmtI(R.fullCups)} 杯\n显示有舍入，计算保留完整精度。`;
  const ws=R.rows.map(r=>r.weight).join('+');
  const weights=R.rows.map(r=>`${r.p.name} ${r.weight} 份（${(r.share*100).toFixed(2)}%）`).join('；');
  let t;
  if(R.method==='cups')t=`店日均杯量法：历史店日均 = 第 ${R.N} 天累计 GMV ÷ 历史杯均价 ÷ 对标门店 ÷ ${R.N} 天\n`+
    R.rows.map(r=>`${r.p.name}：${fmtI(r.act)} ÷ ${r.benchPrice} ÷ ${r.p.store} ÷ ${R.N} ≈ ${(r.act/r.benchPrice/r.p.store/R.N).toFixed(3)} 杯/店/天${r.ext?'（外推）':r.interpolated?'（插值）':''}`).join('\n')+
    `\n加权店日均 ${R.perStore.toFixed(3)} 杯 × 人工系数 ${R.adj} × ${R.nowStores} 家 × ${R.N} 天 × ${R.price} 元 ≈ ${fmtI(R.modelTarget)} 元`;
  else if(R.method==='actual')t=`对标实际值法：模型 GMV = Σ（对标第 ${R.N} 天累计 × 门店折算 × 权重）× 人工系数 ${R.adj}\n`+
    R.rows.map(r=>`${r.p.name}：${fmtI(r.act)} 元 × ${R.scaleApplied&&r.p.store?`(${R.nowStores}/${r.p.store})`:'1'} × ${r.weight}/(${ws})${r.ext?'（外推）':r.interpolated?'（插值）':''}`).join('\n')+`\n模型 GMV ≈ ${fmtI(R.modelTarget)} 元`;
  else{const f=R.comb;t=`衰减曲线法：各对标日曲线按门店和权重合并 × 人工系数 ${R.adj}，整体拟合 g(t)=P·e^(k(t−1))+B，再累加 ${R.N} 天\nP=${f.P.toFixed(2)}，k=${f.k.toFixed(4)}，B=${f.B.toFixed(2)}\n模型 GMV ≈ ${fmtI(R.modelTarget)} 元`}
  if(wdOn()&&R.method!=='curve')t+=`\n已按星期挪：${R.rows.map(r=>`${r.p.name} × ${r.wd.toFixed(3)}`).join('；')}（${weekOf(S.launch)}首发）`;
  return t+`\n权重：${weights}\n动销门店 ${R.nowStores} 家，本次杯均价 ${R.price} 元。显示有舍入，计算保留完整精度。`;
}
