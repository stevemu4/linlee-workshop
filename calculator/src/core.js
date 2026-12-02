/* ===== core.js：数据、模型、目标计算。纯函数，不碰页面，测试直接加载这个文件。 ===== */
const LEVELS=['S','A','B','未分级'], TAGS=['IP联名','跨界联名','代言人','纯产品'];
const NOPTS=[1,3,7,14,21,30,60,90];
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
  const imported=base.partial?new Set(base.projects.map(p=>p.name+'|'+p.launch)):null;
  const list=(imported?[...base.projects,...BUILTIN.projects.filter(p=>!imported.has(p.name+'|'+p.launch))]:base.projects).map(p=>({...p}));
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
const weekdayBasis=H=>H>60?'前 60 天和第 61 天起分别保量':'前 60 天总量不变';
// 第 t 天从历史星期挪到本次星期的系数
function wdDay(histLaunch,t){if(!wdOn())return 1;const h=wdIdx(histLaunch),n=wdIdx(S.launch);return h==null||n==null?1:WDF[(n+t-1)%7]/WDF[(h+t-1)%7]}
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
// 默认延售参照：热饮参照同名冷饮（热粉芭乐葡萄奶 → 粉芭乐葡萄奶），其他按自己的曲线往后推（留空）
function skuDefaultAnchor(p,s){
  if(!/^热/.test(s.name))return '';
  const cold=(p.skuCups||[]).find(x=>x!==s&&!x.delistDay&&x.cup!=='霸王杯'&&x.name===s.name.slice(1));
  return cold?skuKey(p,cold):'';
}
// 补断货用的同项目单品：没下架、不是霸王杯、卖得最多的
function skuSibling(p,s){
  const sib=(p.skuCups||[]).filter(x=>x!==s&&!x.delistDay&&x.cup!=='霸王杯');
  sib.sort((a,b)=>b.dailyCups.reduce((x,y)=>x+y,0)-a.dailyCups.reduce((x,y)=>x+y,0));
  return sib[0]||null;
}
const fullSellOn=()=>S.fullSell!==false;
// 主口径 / 参考口径的叫法
const mainCaliber=()=>fullSellOn()?'满在售':'按参考期动销';
const refCaliber=()=>fullSellOn()?'按参考期动销':'满在售';
// 满在售：每家在卖的门店每天卖几杯（销量 ÷ 当天动销门店）；cov = 动销门店 ÷ 营业门店
function skuPerStore(p,s,L){
  const launch=s.launch||p.launch,regional=s.scope&&s.scope!=='全国',regionBase=Math.max(1,...s.dailyStores.slice(0,7));
  const net=[],dyn=[];
  for(let t=1;t<=L;t++){net.push(regional?regionBase:(netStoresOn(addDays(launch,t-1))||p.store||NETWORK_STORES));dyn.push(s.dailyStores[t-1]||0)}
  // 在卖门店不到 5% 的日子（下架前最后几家、数据缺）几家店的平均放大到全国会失真，改按平时的在售比例
  const ok=(d,i)=>d>=net[i]*.05,covs=dyn.map((d,i)=>ok(d,i)?d/net[i]:0).filter(c=>c>0).sort((a,b)=>a-b),covMed=covs.length?covs[covs.length>>1]:1;
  const per=dyn.map((d,i)=>(s.dailyCups[i]||0)/(ok(d,i)?d:net[i]*covMed));
  return {per,cov:dyn.map((d,i)=>ok(d,i)?d/net[i]:covMed),net,dyn};
}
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
  const {p,s}=ref,base=skuBase(p,s,H,stores),L=base.L,notes=[],fs=fullSellOn();
  const marks=skuMarks(p,s),marked=new Set();
  marks.forEach(m=>{for(let d=Math.max(1,m.from);d<=Math.min(L,m.to);d++)marked.add(d)});
  const ar=prod.anchor&&prod.anchor!==prod.ref?skuFind(prod.anchor):null,anc=ar&&ar.p===p?ar:null;
  const delisted=!!s.delistDay&&L<H;
  const lastDays=[];for(let t=Math.max(1,L-7);t<=L;t++)lastDays.push(t);
  const clean=[];for(let t=Math.min(5,L);t<=L;t++)if(!marked.has(t))clean.push(t);
  const range=list=>list.map(m=>{const e=Math.min(m.to,L);return e>m.from?`第 ${m.from}–${e} 天`:`第 ${m.from} 天`}).join('、');
  /* ---- 老口径：按去年实际动销（当天全国营业门店折算，断货清货照实） ---- */
  const old=base.v.slice();let oldHow='',oldFit=null,ratioA=null;
  if(L<H){
    let av=null;if(anc){const b=skuBase(anc.p,anc.s,H,stores);av=b.v;skuExtend(av,b.L,H);ratioA=ratioOf(base.v,av,lastDays)}
    if(av&&ratioA!=null){for(let t=L+1;t<=H;t++)old[t-1]=av[t-1]*ratioA;oldHow=`按 ${anc.s.name} × ${ratioA.toFixed(3)}`}
    else{skuExtend(old,L,H);oldFit=L+1;oldHow='按自身曲线'}
  }
  /* ---- 满在售：每家在卖的店卖多少 × 今年门店，断货清货按同项目单品补，下架后按自身曲线 ---- */
  const ps=skuPerStore(p,s,L),per=ps.per.slice();let ratioF=null,fillBy='';
  if(marked.size){
    const sib=anc&&!anc.s.delistDay?anc.s:skuSibling(p,s);
    const sp=sib?skuPerStore(p,sib,Math.min(skuDays(sib),L)).per:null;
    if(sp){const ok=clean.filter(t=>sp[t-1]>0);ratioF=ok.length>=3?ratioOf(ps.per,sp,ok):null}
    if(sp&&ratioF!=null){marked.forEach(t=>{if(sp[t-1]>0)per[t-1]=sp[t-1]*ratioF});fillBy=`${sib.name} × ${ratioF.toFixed(3)}`}
    else{marked.forEach(t=>{let a=t-1,b=t+1;while(a>=1&&marked.has(a))a--;while(b<=L&&marked.has(b))b++;
      per[t-1]=a>=1&&b<=L?per[a-1]+(per[b-1]-per[a-1])*(t-a)/(b-a):a>=1?per[a-1]:b<=L?per[b-1]:0});fillBy='前后正常日插值'}
  }
  const full=new Array(H).fill(0);for(let t=1;t<=L;t++)full[t-1]=per[t-1]*stores;
  let fullHow='',fullFit=null;
  if(L<H){
    if(anc){const q=skuPerStore(anc.p,anc.s,Math.min(skuDays(anc.s),H)).per,av=new Array(H).fill(0);q.forEach((x,i)=>av[i]=x*stores);skuExtend(av,q.length,H);
      const r=ratioOf(full,av,lastDays);if(r!=null){for(let t=L+1;t<=H;t++)full[t-1]=av[t-1]*r;fullHow=`按 ${anc.s.name} × ${r.toFixed(3)}`}}
    if(!fullHow){skuExtend(full,L,H);fullFit=L+1;fullHow='按自身曲线（断货补好之后）'}
  }
  const low=ps.cov.reduce((m,c,i)=>c>0&&c<m.c?{c,d:i+1}:m,{c:2,d:0});
  /* ---- 讲解用的拆解（都还没挪星期）：去年原始 → 门店规模 → 在售门店补回 → 断货清货补回 → 下架/外推 ---- */
  const raw=new Array(H).fill(0),scl=new Array(H).fill(0),sale=new Array(H).fill(0),fix=new Array(H).fill(0),ext=new Array(H).fill(0);
  for(let t=1;t<=H;t++){
    if(t<=L){raw[t-1]=s.dailyCups[t-1]||0;scl[t-1]=base.v[t-1];if(fs){const pr=ps.per[t-1]*stores;sale[t-1]=pr-scl[t-1];fix[t-1]=full[t-1]-pr}}
    else ext[t-1]=fs?full[t-1]:old[t-1];
  }
  const actual=fs?full:old,ref2=fs?old:full;
  if(fs){
    if(low.d)notes.push(`去年在卖门店最低 ${pct(low.c)}（第 ${low.d} 天），按今年 ${fmtI(stores)} 家一直在卖补回`);
    if(marked.size)notes.push(`${range(marks)}去年断货/清货，按 ${fillBy} 补`);
  }
  const how=fs?fullHow:oldHow;
  if(L<H)notes.push(delisted?`第 ${s.delistDay} 天下架，之后${how}往后推`:`只有 ${L} 天数据，之后${how}往后推`);
  // 前 60 天、第 61 天起分别保量，只调整各段每天怎么分。
  if(wdOn()){
    const factors=actual.map((_,i)=>wdDay(base.launch,i+1));
    for(const arr of [actual,ref2]){
      for(const [start,end] of [[0,60],[60,H]]){
        let before=0,after=0;
        for(let i=start;i<end;i++){before+=arr[i];after+=arr[i]*factors[i]}
        const scale=after>0?before/after:1;
        for(let i=start;i<end;i++)arr[i]*=factors[i]*scale;
      }
    }
  }
  const cov=new Array(H).fill(null);for(let t=1;t<=L;t++)cov[t-1]=ps.cov[t-1];if(delisted)for(let t=L+1;t<=H;t++)cov[t-1]=0;
  // 讲解图用 BI 动销店数。模型里的低覆盖率回填只用于测算。
  const observedCoverage=ps.net.map((n,i)=>Number.isFinite(s.dailyStores[i])?s.dailyStores[i]/n:null);
  const price=Number.isFinite(prod.price)&&prod.price>0?prod.price:(skuPrice(s)||p.price||21);
  return {prod,p,s,anc,price,priceAuto:!(prod.price>0),L,obs:base.v.slice(0,L),marks,marked,ratioA,ratioF,fitFrom:fs?fullFit:oldFit,extHow:how,fillBy,notes,
    cumA:cumArr(actual),cumF:cumArr(ref2),actual,full:ref2,raw,scl,sale,fix,ext,cov,observedCoverage,histLaunch:base.launch};
}

// 一个产品可以合并几个单品（比如冷热算一款）：各单品分别折算、延售，再逐日相加
function skuProduct(prod,H,stores){
  const refs=[prod.ref,...(Array.isArray(prod.extra)?prod.extra:[])].filter((x,i,a)=>x&&a.indexOf(x)===i);
  const parts=refs.map((r,i)=>{const f=skuFind(r);return f?skuItem({...prod,ref:r,anchor:i?skuDefaultAnchor(f.p,f.s):prod.anchor,price:i||refs.length>1?null:prod.price},H,stores):null}).filter(Boolean);
  if(!parts.length||!skuFind(prod.ref))return null;
  if(parts.length===1){parts[0].parts=parts;parts[0].prod=prod;return parts[0]}
  const sum=k=>parts[0][k].map((_,i)=>parts.reduce((s,x)=>s+x[k][i],0)),actual=sum('actual'),full=sum('full'),raw=sum('raw'),scl=sum('scl'),sale=sum('sale'),fix=sum('fix'),ext=sum('ext');
  const n=Math.min(60,H)-1,w=parts.reduce((s,x)=>s+x.cumA[n],0);
  const price=Number.isFinite(prod.price)&&prod.price>0?prod.price:(w>0?parts.reduce((s,x)=>s+x.price*x.cumA[n],0)/w:parts[0].price);
  const L=Math.max(...parts.map(x=>x.L)),obs=Array.from({length:L},(_,i)=>parts.reduce((s,x)=>s+(x.obs[i]||0),0));
  const ff=parts.map(x=>x.fitFrom).filter(x=>x!=null);
  return {...parts[0],prod,parts,price,priceAuto:!(prod.price>0),L,obs,actual,full,raw,scl,sale,fix,ext,cumA:cumArr(actual),cumF:cumArr(full),fitFrom:ff.length?Math.min(...ff):null,ratioA:null,ratioF:null,anc:null,
    notes:[`合并 ${parts.map(x=>x.s.name).join(' + ')}`,...parts.flatMap(x=>x.notes.map(m=>`${x.s.name}：${m}`))]};
}

/* ---------- 目标测算 ---------- */
// 只留两种算法：按单品（主算法）、衰减曲线（推长周期、做校验）。老数据里的 actual / cups 一律当按单品。
const METHODS=['sku','curve'];
function normMethod(m){return METHODS.includes(m)?m:'sku'}
const LEGACY_METHODS=['actual','cups'];
function storedMethod(m){return LEGACY_METHODS.includes(m)?m:normMethod(m)}
function recalcMethod(m){return LEGACY_METHODS.includes(m)?'curve':normMethod(m)}
function methodName(m){return {actual:'对标实际值',cups:'店日均杯量',curve:'衰减曲线法',sku:'按单品'}[m]||'未知算法'}
function calculationInputError(N,submitted){
  const finite=(v,min)=>Number.isFinite(v)&&v>=min;
  if(!Number.isInteger(N)||N<1||N>90)return '测算天数要是 1–90 的整数。';
  if(!Number.isInteger(S.stores)||S.stores<1)return '门店总数要是大于 0 的整数。';
  if(!finite(S.rate,.01)||S.rate>100)return '参与率要在 0.01%–100% 之间。';
  if(Math.round(S.stores*S.rate/100)<1)return '折算后的动销门店不到 1 家，调一下门店数或参与率。';
  if(S.price!==null&&!finite(S.price,.01))return '杯均价要大于 0，留空就用对标均价。';
  if(!finite(S.adj,.01))return '人工系数要大于 0。';
  if(submitted!==null&&(!Number.isInteger(submitted)||submitted<1))return '提报 GMV 要是大于 0 的整数，留空就用模型值。';
  if(S.launch&&!parseDate(S.launch))return '上线日期无效，按 YYYY-MM-DD 填。';
  if(normMethod(S.method)==='sku'){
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
function compute(N=S.N,submitted=S.submitted){
  const invalid=message=>({error:message,method:S.method,N,rows:[],target:null,modelTarget:null});
  const inputError=calculationInputError(N,submitted);if(inputError)return invalid(inputError);
  const nowStores=Math.round(S.stores*S.rate/100),adj=S.adj/100;
  if(normMethod(S.method)==='sku')return computeSku(N,nowStores,adj,submitted);
  const sel=DATA.filter(p=>S.sel.has(p.id)&&p.id!==S.back);
  const rows=sel.map(p=>{
    const sc=S.scale&&p.store?nowStores/p.store:1;
    const a=actualCum(p,N);
    return {p,sc,act:a.v,ext:a.ext,interpolated:!a.ext&&!p.pts.some(([n])=>n===N),curve:cumF(p.fit,N),noStore:S.scale&&!p.store,weight:S.weights[p.id]??1,benchPrice:S.benchPrices[p.id]||p.price||21,priceEstimated:!p.price&&!S.benchPrices[p.id]};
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
  // A = 对标同期实际累计（只用来和曲线法对一下走势），模型值一律取曲线 C
  const modelTarget=C;
  if(modelTarget!=null&&(!Number.isFinite(modelTarget)||modelTarget<=0))return invalid('结果超出有效范围，检查一下金额、权重和系数。');
  return {method:'curve',scaleApplied:S.scale,N,nowStores,adj,rows,price,autoPrice,A,C,missingStores,comb,back,backAct,modelTarget,target:modelTarget==null?null:(submitted??modelTarget)};
}
function computeSku(N,nowStores,adj,submitted){
  const H=Math.max(60,N),prods=S.products||[];
  const items=prods.map(x=>skuProduct(x,H,nowStores)).filter(Boolean);
  const rows=items.map(it=>({p:it.p,sku:it.s,item:it,sc:1,wd:1,act:it.cumA[N-1]*it.price,full:it.cumF[N-1]*it.price,ext:it.fitFrom!=null&&N>=it.fitFrom,interpolated:false,noStore:false,weight:1,share:1,benchPrice:it.price,priceEstimated:false}));
  const cupsA=items.reduce((s,it)=>s+it.cumA[N-1],0)*adj,cupsF=items.reduce((s,it)=>s+it.cumF[N-1],0)*adj;
  const A=rows.reduce((s,r)=>s+r.act,0)*adj,F=rows.reduce((s,r)=>s+r.full,0)*adj;
  const price=cupsA>0?A/cupsA:21;
  const back=S.back?DATA.find(p=>p.id===S.back):null,backAct=back?actualCum(back,N):null;
  const modelTarget=rows.length&&A>0?A:null;
  return {method:'sku',scaleApplied:true,N,H,nowStores,adj,rows,items,missing:prods.filter(x=>x.ref&&!skuFind(x.ref)).length,unset:prods.filter(x=>!x.ref).length,price,autoPrice:price,A,C:null,missingStores:[],comb:null,back,backAct,
    modelTarget,target:modelTarget==null?null:(submitted??modelTarget),fullTarget:rows.length?F:null,fullCups:cupsF,modelCups:cupsA};
}
// 任意第 t 天的模型累计（当前算法）。
function chartForecastCum(R,t){
  if(t<=0)return 0;
  if(R.method==='sku')return R.items.reduce((s,it)=>s+it.cumA[Math.min(t,R.H)-1]*it.price,0)*R.adj;
  return cumF(R.comb,t);
}
// 其他天数：同一条模型曲线 × 提报/模型比例；当前天数直接用提报值。
function targetAt(R,n){
  if(R.error||R.modelTarget==null||R.target==null)return null;
  return n===R.N?R.target:chartForecastCum(R,n)*R.target/R.modelTarget;
}
function horizonRows(R){
  if(R.error||!R.rows.length||R.modelTarget==null)return [];
  const list=[...new Set([...NOPTS,R.N])].sort((a,b)=>a-b);
  // 60 天以内共享一次拟合。超过 60 天时按该列的天数建模，与点进去的结果一致。
  const models=new Map([[Math.max(60,R.N),R]]);
  return list.flatMap(N=>{
    const H=Math.max(60,N);
    if(!models.has(H))models.set(H,compute(N,null));
    const model=models.get(H),sku=model.method==='sku';
    if(model.error)return [];
    const gmv=N===R.N?R.target:chartForecastCum(model,N);
    const cups=N===R.N?R.target/R.price:sku?model.items.reduce((sum,it)=>sum+it.cumA[N-1],0)*model.adj:gmv/model.price;
    const ext=sku?model.items.some(it=>it.fitFrom!=null&&N>=it.fitFrom):model.rows.some(r=>N>r.p.maxDay);
    return [{N,gmv,cups,perStore:cups/model.nowStores/N,ext}];
  });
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
  const unknown=rows.filter(r=>r.priceEstimated);
  if(unknown.length)notes.push(`${unknown.map(r=>r.p.name).join('、')} 缺历史杯均价，按 21 元估。`);
  if((S.adj!==100||new Set(rows.map(r=>r.weight)).size>1)&&!S.adjustReason.trim())notes.push('调了权重或人工系数，记得写调整理由。');
  if(R.modelTarget!=null&&Math.abs(R.target-R.modelTarget)>.01&&!S.submissionReason.trim())notes.push('提报值和模型值不同，记得写提报理由。');
  const sizes=rows.map(r=>r.act),mn=Math.min(...sizes),mx=Math.max(...sizes);
  if(rows.length>1&&mx>mn*2.5)notes.push(`对标规模差 ${(mx/mn).toFixed(1)} 倍（${fmtW(mn)} ~ ${fmtW(mx)}），平均值参考性有限。`);
  if(A&&C&&Math.abs(A/C-1)>0.08)notes.push(`对标同期实际 ${fmtW(A)}、曲线法 ${fmtW(C)}，相差 ${pct(Math.abs(A/C-1))}，对标走势不太一致，曲线可能不贴。`);
  const ext=rows.filter(r=>r.ext);if(ext.length)notes.push(`${ext.map(r=>`${r.p.name}（${r.p.maxDay} 天）`).join('、')} 数据不够 ${N} 天，按曲线外推。`);
  const bad=rows.filter(r=>r.p.fit.maxErr>0.1);if(bad.length)notes.push(`${bad.map(r=>r.p.name).join('、')} 曲线拟合偏差超过 10%，曲线法慎用。`);
  const ns=rows.filter(r=>r.noStore);if(S.scale&&ns.length)notes.push(`${ns.map(r=>r.p.name).join('、')} 没有门店数，按同规模算。`);
  if(backAct?.ext)notes.push(`${back.name} 数据没到 ${N} 天，对照值是外推的，不能当实际达成。`);
  if(rows.length===1)notes.push('只选了 1 个对标，建议选 2–3 个。');
  rows.forEach(r=>(r.p.flags||[]).forEach(f=>notes.push(`${r.p.name}：${f}`)));
  if(wdOn())notes.push('曲线法是平滑曲线，不按首发星期几挪。');
  return [...new Set(notes)];
}
function skuWarnings(R){
  const notes=[];
  if(R.missing)notes.push(`${R.missing} 个产品的参考单品在对标库里找不到了，没算进去。`);
  if(R.unset)notes.push(`${R.unset} 个产品还没选参考单品，没算进去。`);
  if(!R.items.length)return notes;
  if(fullSellOn()){
    const s=k=>R.items.reduce((a,it)=>a+it[k].slice(0,R.N).reduce((x,v)=>x+v,0),0),sale=s('sale'),base=s('scl');
    notes.push(`目标和备货按满在售：${fmtI(R.nowStores)} 家一直在卖、不断货，参考期断货、清货、下架的部分都补回。按参考期实际动销只作对比。`);
    // 单个产品补回超过三成：多半不只是门店不愿意卖（热饮、地区、口味），单独点名
    R.items.forEach(it=>(it.parts||[it]).forEach(x=>{const b=x.scl.slice(0,R.N).reduce((a,v)=>a+v,0),g=x.sale.slice(0,R.N).reduce((a,v)=>a+v,0);
      if(b>0&&g>b*.3){const c=x.cov.slice(0,Math.min(R.N,x.L)).filter(v=>v>0),lo=c.length?Math.min(...c):null;
        notes.push(`${x.s.name} 在售门店补回 +${pct(g/b)}${lo!=null?`（参考期在卖门店最低只有 ${pct(lo)}）`:''}，补得很多。${/^热/.test(x.s.name)?'热饮很多门店本来就不适合卖（天气、地区），':''}确认一下停卖是不是因为卖得差，是的话调低人工系数或换参考。`)}}));
    if(sale>base*.03)notes.push(`在售门店补回 +${(sale/1e4).toFixed(1)} 万杯（+${pct(sale/base)}）：参考期中途不卖的门店按在卖门店的平均单店补回，假设停卖是成本贵、门店不愿意卖这些原因，不是卖得差。如果停卖的多是卖得差的店，目标会偏高，上会前跟大区确认一下停卖原因。`);
  }else notes.push('目标和备货按参考期实际动销：断货、清货照实算，在售门店掉了也照实算。满在售只作对比。');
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
    R.items.map(it=>`${it.prod.name}（参考 ${it.parts.map(x=>x.s.name).join(' + ')}）：${mainCaliber()} ${fmtI(it.cumA[R.N-1])} 杯，${refCaliber()} ${fmtI(it.cumF[R.N-1])} 杯 × ${it.price} 元${it.notes.length?'\n  '+it.notes.join('\n  '):''}`).join('\n')+
    `\n人工系数 ${R.adj}\n模型 GMV（${mainCaliber()}）≈ ${fmtI(R.modelTarget)} 元，${fmtI(R.modelCups)} 杯；${refCaliber()}参考 ≈ ${fmtI(R.fullTarget)} 元，${fmtI(R.fullCups)} 杯\n显示有舍入，计算保留完整精度。`;
  const weights=R.rows.map(r=>`${r.p.name} ${r.weight} 份（${(r.share*100).toFixed(2)}%）`).join('；');
  const f=R.comb;
  const t=`衰减曲线法：各对标日曲线按门店和权重合并 × 人工系数 ${R.adj}，整体拟合 g(t)=P·e^(k(t−1))+B，再累加 ${R.N} 天\nP=${f.P.toFixed(2)}，k=${f.k.toFixed(4)}，B=${f.B.toFixed(2)}\n模型 GMV ≈ ${fmtI(R.modelTarget)} 元\n对标同期实际（对照用）：${R.rows.map(r=>`${r.p.name} ${fmtI(r.act)} 元 × ${R.scaleApplied&&r.p.store?`(${R.nowStores}/${r.p.store})`:'1'}${r.ext?'（外推）':r.interpolated?'（插值）':''}`).join('；')}`;
  return t+`\n权重：${weights}\n动销门店 ${R.nowStores} 家，本次杯均价 ${R.price} 元。显示有舍入，计算保留完整精度。`;
}

/* ---------- 一页看懂：把目标拆成「去年 → 今年」几步，给讲解卡片用（不碰页面） ---------- */
// ends：分批的每批最后一天（matBatchEnds 的结果），没有就传 []
function storyData(R,ends=[]){
  if(!R||R.error||!R.rows.length||R.modelTarget==null||R.target==null)return null;
  return R.method==='sku'?storySku(R,ends):storyCurve(R,ends);
}
const wan1=v=>(v/1e4).toFixed(1);
const signW=v=>(v>=0?'+':'−')+wan1(Math.abs(v));
// 节假日（只标起始那天）：除夕、清明、五一、端午、中秋、国庆
const HOLIDAYS=[['2024-02-09','除夕'],['2024-04-04','清明'],['2024-05-01','五一'],['2024-06-10','端午'],['2024-09-17','中秋'],['2024-10-01','国庆'],
  ['2025-01-28','除夕'],['2025-04-04','清明'],['2025-05-01','五一'],['2025-05-31','端午'],['2025-10-01','国庆'],['2025-10-06','中秋'],
  ['2026-02-16','除夕'],['2026-04-05','清明'],['2026-05-01','五一'],['2026-06-19','端午'],['2026-09-25','中秋'],['2026-10-01','国庆'],
  ['2027-02-05','除夕'],['2027-04-05','清明'],['2027-05-01','五一'],['2027-06-09','端午'],['2027-09-15','中秋'],['2027-10-01','国庆']];
function holidaysIn(launch,N){const out=[];if(!normDate(launch))return out;for(const [d,n] of HOLIDAYS){const k=diffDays(d,launch);if(k!=null&&k>=0&&k<N)out.push({day:k+1,name:n,date:d})}return out}
// 界面显示两位小数，结果始终采用目标计算的完整精度。
function storyEq(R,C,cups,perNote,storeNote){
  const {N,nowStores:M,price,target}=R,rate=S.rate;
  const daily=fmt2(cups/M/N),cupPrice=fmt2(price),gmv=fmtW(target).slice(0,-1);
  const exact=Number(daily)*M*N*Number(cupPrice)===target&&Number(gmv.replaceAll(',',''))*1e4===target;
  const stores=[rate<100?`${fmtI(S.stores)} 家 × ${rate}% 参与`:'',storeNote].filter(Boolean).join(' · ');
  return [{v:daily,u:'杯',k:'每店每天',d:perNote},
    {op:'×',v:fmtI(M),u:'家',k:'参与门店',d:stores},
    {op:'×',v:String(N),u:'天',k:'考核期',d:C.launch?`${C.dateOf(1)}–${C.dateOf(N)}`:''},
    {op:'×',v:cupPrice,u:'元',k:'杯均价',d:''},
    {op:exact?'=':'≈',v:gmv,u:'万元',k:'GMV 目标',d:`${fmtI(cups)} 杯`,total:true}];
}
function storyCommon(R,ends,finalDaily,histLaunch){
  const N=R.N,M=R.nowStores,cum=cumArr(finalDaily),tot=cum[N-1]||0;
  const pick=[...new Set([1,3,7,14,30,60,N].filter(d=>d<=N&&(N<=7||d!==3)))].sort((a,b)=>a-b);
  const milestones=pick.map(d=>({day:d,cups:cum[d-1],share:tot>0?cum[d-1]/tot:0,label:d===N?`${N} 天`:d===1?'首日':`首 ${d} 天`}));
  const batches=[];let prev=0;
  for(const e of (ends||[]).filter(e=>e>0)){const a=prev+1,b=Math.min(e,N);if(a>N)break;const c=(cum[b-1]||0)-(prev?cum[prev-1]:0);batches.push({i:batches.length+1,from:a,to:b,cups:c,perStore:c/M});prev=e}
  const launch=normDate(S.launch);
  const holidays=[...holidaysIn(launch,N).map(h=>({...h,kind:'now',label:`本次${h.name}`})),...(histLaunch?holidaysIn(histLaunch,N).map(h=>({...h,kind:'hist',label:`参考期${h.name}`})):[])].sort((a,b)=>a.day-b.day);
  return {N,M,milestones,batches,holidays,total:tot,launch,launchWeek:launch?weekOf(launch):'',dateOf:d=>launch?md(addDays(launch,d-1)):''};
}
// 按单品：按销量来源分层，人工系数和提报各有自己的阶段。
const STORY_SRC=[['scl','参考单品实际（按本次门店规模）'],['sale','在售门店补回'],['fix','断货 / 清货补回'],['ext','下架后补卖']];
function storySku(R,ends){
  const N=R.N,a=R.adj,sr=R.target/R.modelTarget,items=R.items,M=R.nowStores,fs=fullSellOn();
  const z=()=>new Array(N).fill(0),sumN=arr=>arr.slice(0,N).reduce((s,v)=>s+v,0);
  // 每天按星期挪的系数（每个产品自己的）
  const L={raw:z(),scl:z(),sale:z(),fix:z(),ext:z()},W={scl:z(),sale:z(),fix:z(),ext:z()};
  items.forEach(it=>{for(let t=0;t<N;t++){const pre=it.scl[t]+it.sale[t]+it.fix[t]+it.ext[t],w=pre>0?it.actual[t]/pre:1;
    L.raw[t]+=it.raw[t];for(const k of ['scl','sale','fix','ext']){L[k][t]+=it[k][t];W[k][t]+=it[k][t]*w}}});
  const tot=k=>sumN(L[k]),raw=tot('raw'),scl=tot('scl'),sale=tot('sale'),fix=tot('fix'),ext=tot('ext');
  const fin=items.reduce((s,it)=>s+sumN(it.actual),0),model=fin*a,target=model*sr,gmv=R.target,price=gmv/target;
  // 阶段：0 原始 / 1 门店规模 / 2 +在售 / 3 +断货 / 4 +下架 / 5 挪星期 / 6 系数 / 7 提报
  const layers=STORY_SRC.map(([k,name])=>{const st=[];for(let g=0;g<=7;g++){
      const on=k==='scl'||(k==='sale'&&g>=2)||(k==='fix'&&g>=3)||(k==='ext'&&g>=4);
      const src=g>=5?W[k]:L[k],mul=g===7?a*sr:g===6?a:1;
      st.push({solid:Array.from({length:N},(_,t)=>!on?0:k==='scl'&&g===0?L.raw[t]:src[t]*mul),ext:z()});}
    return {key:k,name:k==='ext'&&!items.some(it=>it.s.delistDay&&it.s.delistDay<=N)?'数据不够的天数外推':name,stages:st};
  }).filter(l=>l.key==='scl'||l.stages[4].solid.some(v=>v!==0));
  const events=[],marks=[],parts=items.flatMap(it=>it.parts||[it]);
  const hist=[];let regional=false,approx=false;
  for(const x of parts){
    if(x.s.scope&&x.s.scope!=='全国'){regional=true;continue}
    for(let t=0;t<Math.min(N,x.L);t++){
      const net=netStoresOn(addDays(x.histLaunch,t));
      if(!net)approx=true;
      hist.push(net||x.p.store||NETWORK_STORES);
    }
  }
  const hMin=hist.length?Math.min(...hist):null,hMax=hist.length?Math.max(...hist):null;
  const refStores=hMin?`${approx?'约 ':''}${fmtI(hMin)}${hMax!==hMin?'–'+fmtI(hMax):''} 家`:'';
  const histLaunches=[...new Set(parts.map(x=>x.histLaunch))],h0=histLaunches.length===1?histLaunches[0]:null,histWeek=h0?weekOf(h0):'';
  const histYears=[...new Set(histLaunches.map(x=>x.slice(0,4)))];
  const histYear=histYears.length===1?histYears[0]+' 年':'参考期';
  parts.forEach(x=>{
    const name=x.s.name;
    if(x.s.delistDay&&x.s.delistDay<=N)events.push({day:x.s.delistDay,label:`${name} 参考期第 ${x.s.delistDay} 天下架`,how:`本次卖满，之后${x.extHow}往后推`});
    else if(x.L<N)events.push({day:x.L+1,label:`${name} 数据只到第 ${x.L} 天`,how:`之后${x.extHow}往后推`});
    (x.marks||[]).forEach(m=>{const from=Math.max(1,m.from),to=Math.min(N,x.L,m.to);if(from<=to)marks.push({from,to,type:m.type,label:`${name} 参考期${m.type==='clearance'?'清货':'断货'}`})});
  });
  // 只对有历史观测的单品取均值，保留实测为 0 的日子。
  const cov=parts.map(x=>({name:x.s.name,v:Array.from({length:N},(_,t)=>x.observedCoverage[t]??null)}));
  const covAvg=Array.from({length:N},(_,t)=>{const v=cov.map(c=>c.v[t]).filter(x=>x!=null);return v.length?v.reduce((s,x)=>s+x,0)/v.length:null});
  const lowest=covAvg.reduce((m,v,t)=>v!=null&&v<m.v?{v,d:t+1}:m,{v:Infinity,d:0});
  const range=h0?`${h0.slice(0,4)} ${md(h0)}–${md(addDays(h0,N-1))}`:'';
  const steps=[{stage:0,key:'raw',label:`参考单品前 ${N} 天实际`,value:raw,total:raw,
      detail:`${[...new Set(parts.map(x=>x.s.name))].join('、')}${range?`，${range}`:''}${histWeek?`（${histWeek}首发）`:''}。BI 实际杯数`},
    {stage:1,key:'store',label:'按本次门店规模折算',value:scl-raw,total:scl,
      detail:`${refStores?`参考期 ${refStores} → `:''}本次 ${fmtI(M)} 家。每天销量 ÷ 参考门店数 × 本次门店数${regional?'。区域单品按首周动销门店峰值折算':''}。`}];
  if(fs&&Math.abs(sale)>.5)steps.push({stage:2,key:'sale',label:'在售门店补回',value:sale,total:scl+sale,
      detail:`按 ${fmtI(M)} 家全期在售测算，停卖门店按在售门店的单店销量补回。`});
  if(fs&&Math.abs(fix)>.5)steps.push({stage:3,key:'fix',label:'断货 / 清货补回',value:fix,total:scl+sale+fix,
      detail:parts.filter(x=>x.marked.size&&x.fillBy).map(x=>`${x.s.name} ${[...new Set(marks.filter(m=>m.label.startsWith(x.s.name)).map(m=>m.from===m.to?`D${m.from}`:`D${m.from}–${m.to}`))].join('、')} 按 ${x.fillBy} 补`).join('；')||'异常日按同项目单品补'});
  if(Math.abs(ext)>.5)steps.push({stage:4,key:'ext',label:events.some(e=>/下架/.test(e.label))?'下架后补卖':'不够的天数外推',value:ext,total:scl+sale+fix+ext,detail:events.map(e=>`${e.label}，${e.how}`).join('；')});
  if(wdOn())steps.push({stage:5,key:'wd',label:`按${weekOf(S.launch)}首发挪星期`,value:fin-scl-sale-fix-ext,total:fin,detail:`${weekdayBasis(R.H)}。${N<60?'短周期杯数会随首发星期变化。':''}`});
  if(Math.abs(a-1)>1e-9)steps.push({stage:6,key:'adj',label:`人工系数 ${Math.round(a*1000)/10}%`,value:model-fin,total:model,detail:S.adjustReason.trim()||'没写调整理由'});
  if(Math.abs(sr-1)>1e-9)steps.push({stage:7,key:'sub',label:sr>1?'提报上调':'提报下调',value:target-model,total:target,detail:S.submissionReason.trim()||'没写提报理由'});
  const finalDaily=Array.from({length:N},(_,t)=>layers.reduce((s,l)=>s+l.stages[7].solid[t],0));
  const C=storyCommon(R,ends,finalDaily,h0);
  const vs=raw>0?target/raw-1:null;
  const drivers=steps.slice(1).filter(s=>s.key!=='wd'&&Math.abs(s.value)>=target*.01).sort((x,y)=>Math.abs(y.value)-Math.abs(x.value)).slice(0,2).map(s=>`${s.label} ${signW(s.value)} 万`);
  const oldCups=R.fullCups*sr; // 另一个口径（同样乘了系数和提报比例）
  const head=`${N} 天目标 ${wan1(target)} 万杯 · ${fmtW(gmv)}`;
  const sub=(fs?`按满在售（${fmtI(M)} 家一直在卖、不断货）算，`:'按参考期实际动销算，')+
    (vs==null?'':`比参考单品实际${vs>=0?'多':'少'} ${pct(Math.abs(vs))}${drivers.length?`，主要是${drivers.join('、')}`:Math.abs(vs)<.03?'，基本就是按参考期的量走':''}。`)+
    (Number.isFinite(oldCups)&&Math.abs(oldCups/target-1)>.005?(fs?`按参考期实际动销（不补在售、断货）只有 ${wan1(oldCups)} 万杯。`:`按满在售会是 ${wan1(oldCups)} 万杯。`):'');
  // 算式：每店每天几杯是哪来的
  const perParts=items.length>1&&items.length<=3?items.map(it=>`${it.prod.name} ${fmt2(sumN(it.actual)*a*sr/M/N)} 杯`).join(' + '):'';
  const eq=storyEq(R,C,target,perParts,refStores?`参考期 ${refStores}`:'');
  const changes=steps.filter(s=>['adj','sub'].includes(s.key)).map(s=>s.key==='adj'?s.label:'提报调整');
  const eqNote=`日店均按${fs?'满在售':'参考期动销'}口径测算${changes.length?`，含${changes.join('和')}`:''}。${eq.at(-1).op==='≈'?'算式数值已四舍五入。':''}`;
  return {...C,kind:'sku',fs,head,sub,eq,eqNote,histYear,unit:'杯',layers,ghost:L.raw,ghostLabel:`${histYear}实际每天卖的（没折算）`,
    steps,final:{cups:target,gmv,price},events:events.filter(e=>e.day<=N),marks,stageCount:8,
    coverage:fs&&lowest.d?{lines:cov,avg:covAvg,lowest,M,floor:.98,approx:approx||regional}:null};
}
function storyCurve(R,ends){
  const N=R.N,f=R.comb,price=R.price,sr=R.target/R.modelTarget,M=R.nowStores;
  const bonus=Array.from({length:N},(_,t)=>f.P*Math.exp(f.k*t)/price),steady=Array.from({length:N},()=>f.B/price);
  const sb=bonus.reduce((s,v)=>s+v,0),ss=steady.reduce((s,v)=>s+v,0),model=sb+ss,target=model*sr,gmv=R.target;
  const half=f.k<0?Math.log(2)/-f.k:null;
  const z=()=>new Array(N).fill(0);
  const layers=[{key:'steady',name:'稳态（热度退了以后）',stages:[{solid:steady,ext:z()},{solid:steady,ext:z()},{solid:steady.map(v=>v*sr),ext:z()}]},
    {key:'bonus',name:'上新红利',stages:[{solid:z(),ext:z()},{solid:bonus,ext:z()},{solid:bonus.map(v=>v*sr),ext:z()}]}];
  const A=R.A/price;
  const steps=[{stage:0,key:'steady',label:'稳态',value:ss,total:ss,detail:`B = ${fmtI(f.B/price)} 杯/天，每店每天约 ${(f.B/price/M).toFixed(1)} 杯，× ${N} 天`},
    {stage:1,key:'bonus',label:'上新红利',value:sb,total:model,detail:`P·e^(k(t−1))，首日多 ${fmtI(f.P/price)} 杯，k = ${f.k.toFixed(3)}${half?`，热度约每 ${half.toFixed(1)} 天减半`:''}`}];
  if(Math.abs(sr-1)>1e-9)steps.push({stage:2,key:'sub',label:sr>1?'提报上调':'提报下调',value:target-model,total:target,detail:S.submissionReason.trim()||'没写提报理由'});
  const finalDaily=bonus.map((v,t)=>(v+steady[t])*sr);
  const C=storyCommon(R,ends,finalDaily,null);
  const diff=A>0?model/A-1:null;
  const head=`${N} 天目标 ${wan1(target)} 万杯 · ${fmtW(gmv)}`;
  const sub=`上新红利占 ${pct(model>0?sb/model:0)}${half?`，热度大约每 ${half.toFixed(1)} 天减半`:''}${diff!=null?`；对标同期实际 ${wan1(A)} 万杯，曲线${diff>=0?'高':'低'} ${pct(Math.abs(diff))}`:''}。`;
  const eq=storyEq(R,C,target,'对标曲线合成',''),eqNote=`日店均是全期平均。热度回落后，模型估计每店每天约 ${(f.B/price*sr/M).toFixed(1)} 杯。${eq.at(-1).op==='≈'?'算式数值已四舍五入。':''}`;
  return {...C,kind:'curve',head,sub,eq,eqNote,unit:'杯',layers,ghost:null,ghostLabel:'',steps,final:{cups:target,gmv,price},events:[],marks:[],stageCount:3};
}
