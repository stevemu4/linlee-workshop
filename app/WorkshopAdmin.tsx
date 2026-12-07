import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Activity,ArrowLeft,BarChart3,ChevronLeft,ChevronRight,Clock,Coins,MoreHorizontal,RefreshCw,Search,ShieldCheck,UsersRound} from 'lucide-react';
import './workshop-admin.css';
import {DUR,Num,reducedMotion,useIndicator} from './motion';
import {teamRequest} from '../lib/team-client.mjs';
import type {Account} from './Account';

type Tool = 'calculator'|'copydesk'|'briefing'|'merch';
type Metric = 'costMicros'|'tokens'|'calls';
type Totals = {calls:number;errors:number;priced:number;costMicros:number;measured:number;input:number;output:number};
type Series = Totals & {day:string;tool:Tool};
type UsageEvent = {at:number;tool:Tool;operation:string;accountName:string;model:string;outcome:string;durationMs:number;input:number|null;output:number|null;costMicros:number|null};
type Usage = {day:string;days:number;series:Series[];today?:Series[];events:UsageEvent[];hasNext:boolean;budgetCents?:number|null};
type User = {id:string;name:string;createdAt:number;disabled:boolean|number;isAdmin:boolean;usage?:Totals|null};
type Accounts = {counts:{total:number;disabled:number};users:User[];hasNext:boolean};
type AccessAction = 'suspend'|'enable'|'revoke';
type BindingRequest = {title:string;account:string;name:string;person:string;ticket:string};

const endpoint = '/api/admin/workshop';
const tools: Record<Tool,string> = {copydesk:'文案台',briefing:'宣讲 / PPT',calculator:'目标测算',merch:'周边大货'};
const toolKeys = Object.keys(tools) as Tool[];
const operations: Record<string,string> = {plan:'读方案',write:'写候选',review:'模型复核',generate:'生成宣讲稿',extract:'分析方案',document:'生成目标文档','image-import':'识图填表'};
const actions: Record<AccessAction,{label:string;description:string}> = {
 suspend:{label:'停用账号',description:'该账号将立即退出，恢复后需重新登录。浏览器里的项目草稿会保留。'},
 enable:{label:'恢复账号',description:'恢复后，该账号可以使用原密码重新登录。'},
 revoke:{label:'强制退出',description:'该账号的所有现有会话都会失效。本人仍可使用原密码重新登录。'},
};

const integer = new Intl.NumberFormat('zh-CN');
const dateTime = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const dayFormat = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const yuan = (micros:number,digits=2) => '¥'+(micros/1000000).toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const compact = (value:number) => {
 if(value>=1e6) return (value/1e6).toFixed(2)+'M';
 if(value>=1e3) return (value/1e3).toFixed(1)+'K';
 return integer.format(Math.round(value));
};
const sum = (rows:Totals[],key:keyof Totals) => rows.reduce((total,row)=>total+row[key],0);
const metricCost = (rows:Totals[]) => {
 const amount = sum(rows,'costMicros');
 return sum(rows,'calls') && !sum(rows,'priced') ? '—' : yuan(amount,amount>0&&amount<10000?4:2);
};
const metricAmount = (rows:Totals[],metric:Metric) =>
 metric==='tokens' ? sum(rows,'input')+sum(rows,'output') : sum(rows,metric);
const dayMs = 86400000;
const ledgerStartDay = '2026-11-10';

type PeriodProps = {days:number;changeDays:(days:number)=>void};

function Period({days,changeDays}:PeriodProps){
 const ref = useRef<HTMLDivElement>(null);
 useIndicator(ref,'button[aria-pressed=true]',days);
 return (
  <div className="adm-segment" aria-label="统计范围" ref={ref}>
   <span className="m-ind" aria-hidden="true"/>
   {[1,7,30,90].map(n=>(
    <button key={n} aria-pressed={days===n} onClick={()=>changeDays(n)}>
     {n===1?'今日':`近 ${n} 天`}
    </button>
   ))}
  </div>
 );
}

async function requestAdmin<T>(path:string,options?:RequestInit):Promise<T>{
 const response = await fetch(endpoint+path,{cache:'no-store',...options});
 const result = await response.json().catch(()=>null);
 if(!response.ok || !result) throw new Error(result?.error || '管理台暂时无法读取数据。');
 return result;
}

function useAdminData<T>(path:string,version:number){
 const key = path+'@'+version;
 const [result,setResult] = useState<{key:string;data?:T;error?:string}>();
 const last = useRef<T|undefined>(undefined);
 if(result?.key===key && result.data) last.current = result.data;
 useEffect(()=>{
  const controller = new AbortController();
  requestAdmin<T>(path,{signal:controller.signal}).then(data=>{
   if(!controller.signal.aborted) setResult({key,data});
  }).catch(error=>{
   if(!controller.signal.aborted) setResult({key,error:error.message});
  });
  return ()=>controller.abort();
 },[key,path]);
 if(result?.key===key) return result;
 return last.current ? {key,data:last.current,stale:true} as {key:string;data?:T;error?:string;stale?:boolean} : undefined;
}

const mutate = <T,>(body:unknown) => requestAdmin<T>('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

function Pages({page,next,change}:{page:number;next:boolean;change:(n:number)=>void}){
 if(page===1 && !next) return null;
 return (
  <div className="adm-pages">
   <span>第 {page} 页</span>
   <button aria-label="上一页" disabled={page===1} onClick={()=>change(page-1)}><ChevronLeft size={16}/></button>
   <button aria-label="下一页" disabled={!next} onClick={()=>change(page+1)}><ChevronRight size={16}/></button>
  </div>
 );
}

function Loading({error,retry}:{error?:string;retry:()=>void}){
 return (
  <div className="adm-panel adm-message" role={error?'alert':'status'}>
   {error || '正在读取管理数据…'}
   {error && <button className="adm-button" onClick={retry}>重试</button>}
  </div>
 );
}

function UsageChart({data,metric,setMetric,account}:{data:Usage;metric:Metric;setMetric:(m:Metric)=>void;account:User|null}){
 const [hovered,setHovered] = useState<number|null>(null);
 const segRef = useRef<HTMLDivElement>(null);
 useIndicator(segRef,'button[aria-pressed=true]',metric);

 const end = Date.parse(data.day+'T00:00:00Z');
 const start = end-(data.days-1)*dayMs;
 const step = data.days>30 ? 7 : 1;
 const formatDay = (time:number) => new Date(time).toISOString().slice(0,10);

 const buckets = Array.from({length:Math.ceil(data.days/step)},(_,i)=>{
  const first = formatDay(start+i*step*dayMs);
  const last = formatDay(Math.min(end,start+((i+1)*step-1)*dayMs));
  const rows = data.series.filter(row=>row.day>=first && row.day<=last);
  const label = first.slice(5).replace('-','/');
  const period = first===last ? label : `${label} 至 ${last.slice(5).replace('-','/')}`;
  const untracked = last<ledgerStartDay && !rows.length;
  return {first,last,rows,label,period,untracked,total:metricAmount(rows,metric)};
 });

 const maxVal = Math.max(1,...buckets.map(b=>b.total));
 const avgVal = buckets.reduce((acc,b)=>acc+b.total,0) / Math.max(1,buckets.length);
 const hasBudgetLine = metric==='costMicros' && !account && data.budgetCents!=null && data.days<=30;
 const refVal = hasBudgetLine ? data.budgetCents!*10000 : avgVal;
 const ceil = Math.max(maxVal,refVal,1) * 1.15;

 const fmtAxis = (v:number) => {
  if(metric==='costMicros') return '¥'+(v/1e6).toFixed(v>=1e7?0:1);
  if(metric==='tokens') return compact(v);
  return integer.format(Math.round(v));
 };

 const refPct = Math.min(96,Math.max(4,(refVal/ceil)*100));
 const activeBucket = hovered!==null ? buckets[hovered] : null;

 return (
  <section className="adm-panel adm-chart">
   <div className="adm-panel-head">
    <div>
     <div className="adm-title-row">
      <h2>用量趋势</h2>
      <span className="adm-tag adm-numeric">{step===1?'日均 ':'周均 '}{fmtAxis(avgVal)}</span>
     </div>
     <p>{step===1?'按北京时间统计 · 悬停查看各工具明细':'按北京时间每 7 天汇总 · 悬停查看明细'}</p>
    </div>
    <div className="adm-segment" ref={segRef}>
     <span className="m-ind" aria-hidden="true"/>
     <button aria-pressed={metric==='costMicros'} onClick={()=>setMetric('costMicros')}>费用</button>
     <button aria-pressed={metric==='tokens'} onClick={()=>setMetric('tokens')}>Token</button>
     <button aria-pressed={metric==='calls'} onClick={()=>setMetric('calls')}>调用量</button>
    </div>
   </div>

   <div className="adm-chart-stage">
    {activeBucket && (
     <div className="adm-tooltip" role="status">
      <div className="adm-tooltip-head">
       <strong>{activeBucket.period}</strong>
       <span className="adm-numeric">
        {activeBucket.untracked ? '台账未启用' : sum(activeBucket.rows,'calls') ? (metric==='costMicros'?metricCost(activeBucket.rows):compact(activeBucket.total)) : '无调用'}
       </span>
      </div>
      {!activeBucket.untracked && (
       <div className="adm-tooltip-rows">
        {toolKeys.map(tool=>{
         const rows = activeBucket.rows.filter(r=>r.tool===tool);
         const val = metricAmount(rows,metric);
         return (
          <div key={tool}>
           <span><i className={`adm-dot adm-fill-${tool}`}/>{tools[tool]}</span>
           <b className="adm-numeric">{metric==='costMicros'?metricCost(rows):integer.format(val)}</b>
          </div>
         );
        })}
       </div>
      )}
     </div>
    )}

    <div className="adm-chart-frame">
     <div className="adm-yaxis adm-numeric" aria-hidden="true">
      {[1,0.66,0.33,0].map(ratio=><span key={ratio}>{fmtAxis(ceil*ratio)}</span>)}
     </div>
     <div className="adm-chart-main">
      <div className="adm-chart-plot">
       <div className="adm-chart-grid" aria-hidden="true"><span/><span/><span/><span/></div>
       {refVal>0 && (
        <div className="adm-refline" style={{bottom:`${refPct}%`}} aria-hidden="true">
         <span className="adm-numeric">{hasBudgetLine?'预算线 ':'均值 '}{fmtAxis(refVal)}</span>
        </div>
       )}
       <div className="adm-bars" style={{gridTemplateColumns:`repeat(${buckets.length},minmax(0,1fr))`}}>
        {buckets.map((bucket,index)=>(
         <div
          key={bucket.first}
          className={`adm-bar-slot${hovered===index?' is-active':''}`}
          onMouseEnter={()=>setHovered(index)}
          onMouseLeave={()=>setHovered(null)}
          onFocus={()=>setHovered(index)}
          onBlur={()=>setHovered(null)}
          tabIndex={0}
          aria-label={`${bucket.period}，${bucket.untracked?'台账尚未启用':metric==='costMicros'?metricCost(bucket.rows):integer.format(bucket.total)}`}
          role="img"
         >
          <div className="adm-bar-track">
           <div className="adm-bar-stack">
            {bucket.total>0 && toolKeys.map(tool=>{
             const val = metricAmount(bucket.rows.filter(r=>r.tool===tool),metric);
             return val>0 && <span key={tool} className={`adm-fill-${tool}`} style={{height:`${(100*val)/ceil}%`}}/>;
            })}
           </div>
          </div>
         </div>
        ))}
       </div>
      </div>
      <div className="adm-xaxis adm-numeric" style={{gridTemplateColumns:`repeat(${buckets.length},minmax(0,1fr))`}}>
       {buckets.map((bucket,index)=>{
        const show = buckets.length<=10 || index===0 || index===buckets.length-1 || index%Math.ceil(buckets.length/6)===0;
        return <span key={bucket.first}>{show ? bucket.label : ''}</span>;
       })}
      </div>
     </div>
    </div>
   </div>

   <div className="adm-chart-foot">
    <div className="adm-legend">
     {toolKeys.map(tool=><span key={tool}><i className={`adm-fill-${tool}`}/>{tools[tool]}</span>)}
    </div>
    <span className="adm-muted">按 DeepSeek 官方峰时单价估算</span>
   </div>
  </section>
 );
}

function ToolMix({series,metric}:{series:Series[];metric:Metric}){
 const totals = toolKeys.map(tool=>{
  const rows = series.filter(r=>r.tool===tool);
  return {tool,rows,value:metricAmount(rows,metric)};
 });
 const grand = totals.reduce((acc,item)=>acc+item.value,0);
 const tag = metric==='costMicros'?'费用占比':metric==='tokens'?'Token 占比':'调用占比';

 return (
  <section className="adm-panel adm-mix">
   <div className="adm-panel-head">
    <div><h2>工具消耗分布</h2><p>当前统计周期与维度</p></div>
    <span className="adm-tag">{tag}</span>
   </div>
   <div className="adm-mix-big adm-numeric">
    <strong>{metric==='costMicros'?metricCost(series):metric==='tokens'?compact(grand):integer.format(grand)}</strong>
    <span>{metric==='costMicros'?'总估算费用':metric==='tokens'?'总 Token':'次模型调用'}</span>
   </div>
   <div className="adm-mix-callouts">
    {totals.map(({tool,value})=>{
     const pct = grand ? Math.round((value/grand)*100) : 0;
     return (
      <div key={tool} className={`adm-mix-col adm-border-${tool}`}>
       <strong className="adm-numeric">{pct}%</strong>
       <span>{tools[tool]}</span>
      </div>
     );
    })}
   </div>
   <div className="adm-mix-bar" aria-hidden="true">
    {totals.map(({tool,value})=>{
     const pct = grand ? (value/grand)*100 : 0;
     return pct>0 && <span key={tool} className={`adm-fill-${tool}`} style={{width:`${pct}%`}}/>;
    })}
   </div>
   <div className="adm-mix-list">
    {totals.map(({tool,rows,value})=>(
     <div key={tool}>
      <span><i className={`adm-dot adm-fill-${tool}`}/>{tools[tool]}</span>
      <b className="adm-numeric">{metric==='costMicros'?metricCost(rows):metric==='tokens'?compact(value):`${integer.format(value)} 次`}</b>
     </div>
    ))}
   </div>
  </section>
 );
}

function Budget({today:rows,budgetCents,refresh}:{today:Series[];budgetCents:number|null;refresh:()=>void}){
 const [editing,setEditing] = useState(false);
 const [value,setValue] = useState(budgetCents===null?'':String(budgetCents/100));
 const [busy,setBusy] = useState(false),[error,setError] = useState('');

 useEffect(()=>{
  setValue(budgetCents===null?'':String(budgetCents/100));
 },[budgetCents]);

 const today = sum(rows,'costMicros');
 const unpriced = sum(rows,'calls')-sum(rows,'priced');
 const budgetMicros = budgetCents===null ? null : budgetCents*10000;
 const percent = budgetMicros ? Math.round((today/budgetMicros)*100) : 0;
 const over = budgetMicros!==null && today>budgetMicros;
 const near = budgetMicros!==null && today>=budgetMicros*0.8 && !over;

 async function save(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');
  try{
   await mutate({action:'budget',cents:value.trim()?Math.round(Number(value)*100):null});
   setEditing(false);
   refresh();
  }catch(err){
   setError((err as Error).message);
  }finally{
   setBusy(false);
  }
 }

 return (
  <section className="adm-panel adm-budget">
   <div className="adm-panel-head">
    <div><h2>今日预算提醒</h2><p>按北京时间每日累计</p></div>
    <button type="button" className="adm-button adm-btn-sm" onClick={()=>setEditing(v=>!v)}>
     {editing?'收起':'设置预算'}
    </button>
   </div>
   <div className="adm-budget-row">
    <div className="adm-budget-numbers adm-numeric">
     <strong>{metricCost(rows)}</strong>
     <span>{budgetMicros===null?'未设提醒':' / '+yuan(budgetMicros)}</span>
    </div>
    <span className={`adm-pill ${budgetMicros===null?'neutral':over?'off':near?'warn':'good'}`}>
     {budgetMicros!==null && <i className="adm-dot"/>}
     {budgetMicros===null?'未开启':over?`已超线 ${percent}%`:near?`接近上限 ${percent}%`:`健康 · ${percent}%`}
    </span>
   </div>
   <div className="adm-progress-track" role="progressbar" aria-label="今日估算费用占提醒线的比例" aria-valuenow={Math.min(percent,100)} aria-valuemin={0} aria-valuemax={100}>
    <div className={`adm-progress-fill ${over?'is-over':near?'is-warn':''}`} style={{width:`${Math.min(percent,100)}%`}}/>
   </div>
   <p className={over?'adm-budget-warn':'adm-muted'}>
    {budgetMicros===null
     ? '点击右上角「设置预算」开启每日费用提醒。'
     : over
      ? `已超出每日提醒线 ${yuan(today-budgetMicros)}。`
      : `今日剩余可用提醒额度 ${yuan(Math.max(0,budgetMicros-today))}。`}
    {unpriced>0 && ` 另有 ${unpriced} 次未计价。`}
   </p>
   {editing && (
    <form onSubmit={save} className="adm-budget-form">
     <label htmlFor="adm-budget-amount">每日提醒金额（元，留空关闭提醒）</label>
     <div>
      <input id="adm-budget-amount" type="number" min="0.01" max="100000" step="0.01" value={value} onChange={e=>setValue(e.target.value)} placeholder="例如 50.00"/>
      <button className="adm-button adm-primary" disabled={busy}>{busy?'保存中':'保存'}</button>
     </div>
     <small>提醒仅显示在管理台，AI 调用照常运行。</small>
     {error && <p role="alert" className="adm-error">{error}</p>}
    </form>
   )}
  </section>
 );
}

function UsageView({version,refresh,days,account,tool}:{version:number;refresh:()=>void;days:number;account:User|null;tool:string}){
 const [page,setPage] = useState(1);
 const [metric,setMetric] = useState<Metric>('costMicros');

 useEffect(()=>{ setPage(1); },[days,tool,account?.id]);

 const result = useAdminData<Usage>(`?days=${days}&tool=${tool}&page=${page}`+(account?'&accountId='+encodeURIComponent(account.id):''),version);
 const data = result?.data;

 const calls = data ? sum(data.series,'calls') : 0;
 const errors = data ? sum(data.series,'errors') : 0;
 const priced = data ? sum(data.series,'priced') : 0;
 const measured = data ? sum(data.series,'measured') : 0;
 const totalCost = data ? sum(data.series,'costMicros') : 0;
 const totalIn = data ? sum(data.series,'input') : 0;
 const totalOut = data ? sum(data.series,'output') : 0;
 const totalTokens = totalIn + totalOut;
 const unpriced = calls - priced;
 const successRate = calls ? (((calls-errors)/calls)*100).toFixed(1) : null;
 const inPct = totalTokens ? Math.round((totalIn/totalTokens)*100) : 0;
 const outPct = totalTokens ? 100 - inPct : 0;
 const avgUnitCost = priced ? totalCost / priced : 0;
 const avgLatency = data?.events.length
  ? (data.events.reduce((acc,e)=>acc+e.durationMs,0) / data.events.length / 1000).toFixed(1)
  : null;

 // Sparkline bars from daily totals (last 10 days)
 const sparkValues = data ? Array.from(
  data.series.reduce((map,row)=>map.set(row.day,(map.get(row.day)||0)+row.costMicros),new Map<string,number>()).values()
 ).slice(-10) : [];
 const sparkMax = Math.max(1,...sparkValues);

 if(!data) return <Loading error={result?.error} retry={refresh}/>;

 return (
  <div className={`adm-stack ${(result as {stale?:boolean})?.stale?'adm-stale':''}`}>
   <section className="adm-metrics">
    <article className="adm-stat">
     <div className="adm-stat-top">
      <span>估算费用</span>
      <i className="adm-icon-badge is-accent"><Coins size={15}/></i>
     </div>
     <div className="adm-stat-split">
      <div>
       <strong className="adm-numeric"><Num value={totalCost}>{metricCost(data.series)}</Num></strong>
       <small>{unpriced ? `${integer.format(unpriced)} 次未计入估算` : '人民币 · 峰时单价'}</small>
      </div>
      {sparkValues.length>1 && (
       <div className="adm-spark" aria-hidden="true">
        {sparkValues.map((v,i)=>(
         <span key={i} className={v===sparkMax&&v>0?'is-peak':''} style={{height:`${Math.max(16,Math.round((v/sparkMax)*100))}%`}}/>
        ))}
       </div>
      )}
     </div>
    </article>

    <article className="adm-stat">
     <div className="adm-stat-top">
      <span>模型调用</span>
      <i className="adm-icon-badge is-blue"><Activity size={15}/></i>
     </div>
     <strong className="adm-numeric"><Num value={calls}>{integer.format(calls)}</Num></strong>
     <div className="adm-stat-meta">
      <span className={`adm-pill ${errors>0?'warn':'good'}`}><i className="adm-dot"/>{successRate===null?'暂无调用':successRate+'% 成功'}</span>
      <small className="adm-numeric">{integer.format(errors)} 次异常</small>
     </div>
    </article>

    <article className="adm-stat">
     <div className="adm-stat-top">
      <span>Token 消耗</span>
      <i className="adm-icon-badge is-amber"><BarChart3 size={15}/></i>
     </div>
     <div className="adm-stat-inline">
      <strong className="adm-numeric">{measured||!calls ? compact(totalTokens) : '—'}</strong>
      <small className="adm-numeric">{totalTokens ? `入 ${inPct}% · 出 ${outPct}%` : `${integer.format(measured)} 次有回执`}</small>
     </div>
     <div className="adm-ratio-bar" aria-hidden="true">
      <span className="adm-fill-copydesk" style={{width:`${inPct}%`}}/>
      <span className="adm-fill-briefing" style={{width:`${outPct}%`}}/>
     </div>
    </article>

    <article className="adm-stat">
     <div className="adm-stat-top">
      <span>{avgLatency ? '近期平均耗时' : '单次均价'}</span>
      <i className="adm-icon-badge is-purple"><Clock size={15}/></i>
     </div>
     <strong className="adm-numeric">
      {avgLatency ? <>{avgLatency}<em className="adm-unit">s</em></> : (priced ? yuan(avgUnitCost,4) : '—')}
     </strong>
     <small className="adm-numeric">
      {avgLatency ? `单次均价 ${priced?yuan(avgUnitCost,3):'—'} · 本页均值` : `已计价 ${integer.format(priced)} 次`}
     </small>
    </article>
   </section>

   <section className={`adm-analysis${account?' adm-analysis-account':''}`}>
    <UsageChart data={data} metric={metric} setMetric={setMetric} account={account}/>
    <div className="adm-side-stack">
     <ToolMix series={data.series} metric={metric}/>
     {!account && data.today && <Budget today={data.today} budgetCents={data.budgetCents??null} refresh={refresh}/>}
    </div>
   </section>

   <section className="adm-panel adm-table-panel">
    <div className="adm-panel-head adm-table-head">
     <div><h2>调用明细</h2><p>逐次记录工作坊发起的模型调用 · 保留 90 天</p></div>
     <span className="adm-tag adm-numeric">本页 {data.events.length} 条</span>
    </div>
    {data.events.length ? (
     <div className="adm-table-scroll">
      <table>
       <thead>
        <tr>
         <th>时间</th><th>账号</th><th>工具与操作</th><th>模型</th><th>状态</th>
         <th className="adm-right">输入 / 输出</th><th className="adm-right">耗时</th><th className="adm-right">估算费用</th>
        </tr>
       </thead>
       <tbody>
        {data.events.map((row,index)=>{
         const ok = row.outcome==='response';
         const slow = row.durationMs>=8000;
         return (
          <tr key={row.at+'-'+index}>
           <td className="adm-numeric adm-muted">{dateTime.format(row.at)}</td>
           <td className="adm-account-name"><b>{row.accountName}</b></td>
           <td>
            <span className="adm-tool-cell">
             <i className={`adm-dot adm-fill-${row.tool}`}/>
             <b>{tools[row.tool]}</b>
             <span className="adm-muted">{operations[row.operation]||row.operation}</span>
            </span>
           </td>
           <td><code className="adm-code">{row.model}</code></td>
           <td>
            <span className={`adm-pill ${ok?'good':'off'}`}>
             <i className="adm-dot"/>{ok?'已返回':row.outcome==='http-error'?'接口异常':'连接异常'}
            </span>
           </td>
           <td className="adm-numeric adm-right" title={row.input!==null&&row.output!==null?`输入 ${integer.format(row.input)} / 输出 ${integer.format(row.output)}`:undefined}>
            {row.input===null||row.output===null ? <span className="adm-faint">—</span> : <>{compact(row.input)} <span className="adm-faint">/</span> {compact(row.output)}</>}
           </td>
           <td className={`adm-numeric adm-right ${slow?'adm-slow':'adm-muted'}`}>{(row.durationMs/1000).toFixed(1)} s</td>
           <td className="adm-numeric adm-right"><b>{row.costMicros===null?'—':yuan(row.costMicros,4)}</b></td>
          </tr>
         );
        })}
       </tbody>
      </table>
     </div>
    ) : (
     <div className="adm-empty"><BarChart3 size={22}/><b>这个时段暂无调用记录</b><span>工作坊用量台账于 {ledgerStartDay} 启用。</span></div>
    )}
    <Pages page={page} next={data.hasNext} change={setPage}/>
   </section>

   <p className="adm-footnote">
    费用按已识别的 DeepSeek 官方峰时单价估算，实际扣费以供应商账单为准。
    <a href="https://api-docs.deepseek.com/zh-cn/quick_start/pricing/" target="_blank" rel="noreferrer">查看计价规则 ↗</a>
   </p>
  </div>
 );
}

function AccessDialog({target,close,done}:{target:{user:User;action:AccessAction};close:()=>void;done:(message:string)=>void}){
 const dialog = useRef<HTMLDialogElement>(null);
 const [busy,setBusy] = useState(false),[error,setError] = useState(''),[closing,setClosing] = useState(false);
 const dismiss = () => { setClosing(true); setTimeout(()=>dialog.current?.close(),reducedMotion()?0:DUR.fast); };
 useEffect(()=>{ dialog.current?.showModal(); },[]);

 async function confirm(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');
  try{
   await mutate({action:target.action,id:target.user.id,name:target.user.name});
   done(actions[target.action].label+'成功。');
  }catch(err){
   setError((err as Error).message);setBusy(false);
  }
 }

 return (
  <dialog ref={dialog} className="adm-dialog" data-closing={closing||undefined} aria-labelledby="adm-confirm-title" onClose={close} onCancel={e=>{e.preventDefault();if(!busy)dismiss();}}>
   <form onSubmit={confirm}>
    <span className="adm-kicker">ACCOUNT ACCESS</span>
    <h2 id="adm-confirm-title">{actions[target.action].label}</h2>
    <p className="adm-dialog-name">{target.user.name}</p>
    <p className="adm-muted">{actions[target.action].description}</p>
    {error && <p role="alert" className="adm-error">{error}</p>}
    <div className="adm-dialog-actions">
     <button type="button" className="adm-button" disabled={busy} autoFocus onClick={dismiss}>取消</button>
     <button className={`adm-button ${target.action==='enable'?'adm-primary':'adm-danger'}`} disabled={busy}>
      {busy?'处理中…':'确认'+actions[target.action].label}
     </button>
    </div>
   </form>
  </dialog>
 );
}

function AccountView({operator,version,refresh,days,openUsage,onPendingCount}:{operator:Account;version:number;refresh:()=>void;days:number;openUsage:(user:User)=>void;onPendingCount:(n:number)=>void}){
 const [team,setTeam] = useState<{requests:BindingRequest[];members:{account:string;person:string}[];people:{id:string;title:string;role:string}[]}>();
 const [seats,setSeats] = useState<Record<string,string>>({});
 const [binding,setBinding] = useState(false);
 const [search,setSearch] = useState(''),[query,setQuery] = useState(''),[status,setStatus] = useState(''),[page,setPage] = useState(1);
 const [target,setTarget] = useState<{user:User;action:AccessAction}|null>(null);
 const openMenu = useRef<HTMLDivElement|null>(null);
 const [message,setMessage] = useState('');

 useEffect(()=>{ setPage(1); },[days]);
 useEffect(()=>{
  const dismiss = () => openMenu.current?.hidePopover();
  window.addEventListener('resize',dismiss);
  window.addEventListener('scroll',dismiss,true);
  return ()=>{
   window.removeEventListener('resize',dismiss);
   window.removeEventListener('scroll',dismiss,true);
  };
 },[]);

 function placeMenu(popup:HTMLDivElement){
  const button = popup.previousElementSibling;
  if(!button) return;
  const rect = button.getBoundingClientRect();
  const top = rect.bottom + 4;
  popup.style.top = (top + popup.offsetHeight <= window.innerHeight ? top : Math.max(4,rect.top-popup.offsetHeight-4))+'px';
  popup.style.left = Math.max(4,rect.right-popup.offsetWidth)+'px';
  openMenu.current = popup;
  popup.querySelector('button')?.focus({preventScroll:true});
 }

 useEffect(()=>{
  let live = true;
  teamRequest(operator.id,'?view=members').then(value=>{
   if(!live) return;
   setTeam(value);
   onPendingCount(value?.requests?.length || 0);
  }).catch(e=>{
   if(live) setMessage(e.message);
  });
  return ()=>{ live = false; };
 },[operator.id,version,onPendingCount]);

 function seatLabel(id:string){
  const p = team?.people.find(item=>item.id===id);
  if(!p || !team) return '';
  const same = team.people.filter(other=>other.title===p.title);
  return same.length>1 ? `${p.title} · ${same.findIndex(other=>other.id===id)+1}` : p.title;
 }

 async function bind(u:User,person:string,expected:string|null){
  setBinding(true);
  try{
   await teamRequest(operator.id,'',{op:'bind',account:u.id,name:u.name,person:person||null,expected});
   setMessage(`已更新 ${u.name} 的营销部访问权限。`);
   refresh();
  }catch(e){
   setMessage((e as Error).message);
   refresh();
  }finally{
   setBinding(false);
  }
 }

 async function review(req:BindingRequest,decision:'approve'|'decline'){
  setBinding(true);
  try{
   await teamRequest(operator.id,'',{op:'reviewBinding',account:req.account,ticket:req.ticket,decision,seat:seats[req.ticket]||null});
   setMessage(`${decision==='approve'?'已通过 ':'已驳回 '}${req.name} 的绑定申请。`);
  }catch(e){
   setMessage((e as Error).message);
  }finally{
   setBinding(false);
   refresh();
  }
 }

 const result = useAdminData<Accounts>(`?view=accounts&q=${encodeURIComponent(query)}&status=${status}&page=${page}&days=${days}`,version);
 const data = result?.data;
 const pageSpend = data ? Math.max(1,data.users.reduce((acc,u)=>acc+(u.usage?.costMicros||0),0)) : 1;

 function searchAccounts(event:FormEvent){
  event.preventDefault();setPage(1);setQuery(search.trim());
 }

 return (
  <div className="adm-stack">
   {data && (
    <section className="adm-metrics adm-account-metrics">
     <article className="adm-stat adm-stat-compact">
      <div><span>注册账号</span><strong className="adm-numeric">{integer.format(data.counts.total)}</strong></div>
      <span className="adm-pill neutral">全员台账</span>
     </article>
     <article className="adm-stat adm-stat-compact">
      <div><span>可登录账号</span><strong className="adm-numeric">{integer.format(data.counts.total-data.counts.disabled)}</strong></div>
      <span className="adm-pill good">
       <i className="adm-dot"/>{data.counts.total?Math.round(((data.counts.total-data.counts.disabled)/data.counts.total)*100):100}% 正常
      </span>
     </article>
     <article className="adm-stat adm-stat-compact">
      <div><span>已停用账号</span><strong className="adm-numeric">{integer.format(data.counts.disabled)}</strong></div>
      <span className={`adm-pill ${data.counts.disabled?'off':'neutral'}`}>可随时恢复</span>
     </article>
    </section>
   )}

   {Boolean(team?.requests?.length) && (
    <section className="adm-pending-wrap">
     <div className="adm-section-head">
      <div className="adm-title-row">
       <h2>待审核的岗位申请</h2>
       <span className="adm-pill warn"><i className="adm-dot"/>{team!.requests.length} 条待处理</span>
      </div>
      <span className="adm-muted">审核后立即生效营销部共享权限</span>
     </div>
     <div className="adm-pending-grid">
      {team!.requests.map(req=>(
       <article key={req.ticket} className="adm-panel adm-pending-card">
        <div className="adm-pending-meta">
         <span className="adm-kicker">{req.title}</span>
         <strong>{req.name}</strong>
        </div>
        <div className="adm-pending-foot">
         <select aria-label={`${req.name} 的项目分工`} value={seats[req.ticket]||''} onChange={e=>setSeats({...seats,[req.ticket]:e.target.value})}>
          <option value="">分配为新岗位</option>
          {team!.people.filter(p=>p.role===req.title && !team!.members.some(m=>m.person===p.id)).map(p=>(
           <option key={p.id} value={p.id}>承接已有分工 · {seatLabel(p.id)}</option>
          ))}
         </select>
         <div className="adm-row-actions">
          <button className="adm-button adm-primary adm-btn-sm" disabled={binding} onClick={()=>void review(req,'approve')}>通过</button>
          <button className="adm-button adm-btn-sm" disabled={binding} onClick={()=>void review(req,'decline')}>驳回</button>
         </div>
        </div>
       </article>
      ))}
     </div>
    </section>
   )}

   <section className="adm-panel adm-table-panel">
    <div className="adm-panel-head adm-table-head adm-accounts-head">
     <div><h2>注册账号</h2><p>台账自 {ledgerStartDay} 启用 · 含周期 Token、费用占比与团队权限</p></div>
     <form className="adm-filter-row" onSubmit={searchAccounts}>
      <label className="adm-search">
       <Search size={14}/>
       <span className="adm-sr">搜索账号</span>
       <input placeholder="搜索账号…" value={search} maxLength={200} onChange={e=>{setSearch(e.target.value);if(!e.target.value){setQuery('');setPage(1);}}}/>
      </label>
      <label className="adm-select">
       <span className="adm-sr">账号状态</span>
       <select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}>
        <option value="">全部状态</option>
        <option value="enabled">可登录</option>
        <option value="disabled">已停用</option>
       </select>
      </label>
     </form>
    </div>

    {message && <p role="status" className="adm-notice" key={message}>{message}</p>}

    {!data ? <Loading error={result?.error} retry={refresh}/> : data.users.length ? (
     <div className="adm-table-scroll">
      <table>
       <thead>
        <tr>
         <th>账号</th><th>角色</th><th>营销部共享权限</th><th>状态</th>
         <th className="adm-right">周期 Token</th><th className="adm-right">估算费用与本页占比</th><th className="adm-right">操作</th>
        </tr>
       </thead>
       <tbody>
        {data.users.map(user=>{
         const spend = user.usage?.costMicros || 0;
         const share = user.usage ? Math.round((spend/pageSpend)*100) : 0;
         const lit = spend===0 ? 0 : Math.max(1,Math.min(4,Math.ceil(share/15)));
         const meterTone = lit>=3 ? 'is-high' : lit===2 ? 'is-mid' : 'is-low';
         return (
          <tr key={user.id}>
           <td className="adm-account-name">
            <div className="adm-user-cell">
             <span className="adm-avatar" aria-hidden="true">{user.name.slice(0,1)}</span>
             <div><b>{user.name}</b><small>注册于 {dayFormat.format(user.createdAt)}</small></div>
            </div>
           </td>
           <td>{user.isAdmin ? <span className="adm-pill admin"><ShieldCheck size={12}/>管理员</span> : <span className="adm-muted">成员</span>}</td>
           <td>
            <select
             className="adm-inline-select"
             aria-label={`${user.name} 的营销部成员绑定`}
             disabled={!team||binding}
             value={team?.members.find(m=>m.account===user.id)?.person||''}
             onChange={e=>void bind(user,e.target.value,team?.members.find(m=>m.account===user.id)?.person||null)}
            >
             <option value="">{user.isAdmin?'管理员 · 未绑定':'未授权'}</option>
             {team?.people.map(p=>(
              <option key={p.id} value={p.id} disabled={team.members.some(m=>m.person===p.id && m.account!==user.id)}>{seatLabel(p.id)}</option>
             ))}
            </select>
           </td>
           <td>
            <span className={`adm-pill ${user.disabled?'off':'good'}`}>
             <i className="adm-dot"/>{user.disabled?'已停用':'可登录'}
            </span>
           </td>
           <td className="adm-numeric adm-right">
            {user.usage===undefined ? '—' : !user.usage ? <><b>0</b><small>暂无调用</small></> : (
             <div title={user.usage.measured?`入 ${integer.format(user.usage.input)} · 出 ${integer.format(user.usage.output)}`:undefined}>
              <b>{user.usage.measured ? compact(user.usage.input+user.usage.output) : '—'}</b>
              <small>{integer.format(user.usage.calls)} 次调用</small>
             </div>
            )}
           </td>
           <td className="adm-numeric adm-right">
            <div className="adm-spend-cell">
             <b>{user.usage===undefined?'—':metricCost(user.usage?[user.usage]:[])}</b>
             <span className="adm-meter" title={`占本页消耗 ${share}%`} aria-hidden="true">
              {[0,1,2,3].map(i=><i key={i} className={i<lit?meterTone:''}/>)}
             </span>
             <span className="adm-share-pct">{share}%</span>
            </div>
           </td>
           <td className="adm-right">
            <div className="adm-row-actions adm-right-actions">
             <button className="adm-button adm-btn-sm adm-usage-link" onClick={()=>openUsage(user)}>用量</button>
             {!user.isAdmin && (
              <div className="adm-menu-wrap">
               <button
                type="button"
                className="adm-button adm-btn-sm adm-icon-btn"
                aria-label="更多账号操作"
                aria-haspopup="menu"
                popoverTarget={'adm-actions-'+user.id}
               >
                <MoreHorizontal size={15}/>
               </button>
               <div id={'adm-actions-'+user.id} className="adm-dropdown" role="menu" popover="auto"
                onToggle={e=>{
                 if(e.newState==='open') placeMenu(e.currentTarget);
                 else if(openMenu.current===e.currentTarget) openMenu.current=null;
                }}>
                 {!user.disabled && (
                  <button type="button" role="menuitem" onClick={()=>{openMenu.current?.hidePopover();setTarget({user,action:'revoke'});}}>
                   强制退出会话
                  </button>
                 )}
                 <button
                  type="button"
                  role="menuitem"
                  className={user.disabled?'is-accent':'is-danger'}
                  onClick={()=>{openMenu.current?.hidePopover();setTarget({user,action:user.disabled?'enable':'suspend'});}}
                 >
                  {user.disabled?'恢复账号':'停用账号'}
                 </button>
               </div>
              </div>
             )}
            </div>
           </td>
          </tr>
         );
        })}
       </tbody>
      </table>
     </div>
    ) : (
     <div className="adm-empty"><UsersRound size={22}/><b>没有匹配的账号</b><span>可清空搜索或切换账号状态。</span></div>
    )}
    {data && <Pages page={page} next={data.hasNext} change={setPage}/>}
   </section>

   {target && <AccessDialog target={target} close={()=>setTarget(null)} done={notice=>{setMessage(notice);setTarget(null);refresh();}}/>}
  </div>
 );
}

export default function WorkshopAdmin({user}:{user:Account}){
 const [view,setView] = useState<'usage'|'accounts'>('usage');
 const [version,setVersion] = useState(0);
 const [days,setDays] = useState(7);
 const [tool,setTool] = useState('');
 const [account,setAccount] = useState<User|null>(null);
 const [pendingCount,setPendingCount] = useState(0);
 const [spin,setSpin] = useState(0);

 const refresh = () => setVersion(n=>n+1);
 function selectView(next:'usage'|'accounts'){ setAccount(null); setView(next); }

 const navRef = useRef<HTMLElement>(null);
 useIndicator(navRef,'button[aria-pressed=true]',account?.id||view);
 const inUsage = view==='usage' || Boolean(account);

 return (
  <main className="workshop-admin">
   <header className="adm-topbar">
    <div className="adm-topbar-inner">
     <div className="adm-crumb">
      <span className="adm-brand-badge" aria-hidden="true">林</span>
      <span className="adm-muted">林里工作坊</span>
      <span className="adm-faint">/</span>
      <strong>管理台</strong>
      <span className="adm-pill good adm-admin-tag"><i className="adm-dot"/>管理员</span>
     </div>
     <div className="adm-topbar-actions">
      <button className="adm-button" onClick={()=>{setSpin(n=>n+1);refresh();}}>
       <RefreshCw size={14} key={spin} className={spin?'adm-spin-once':undefined}/>
       <span>刷新</span>
      </button>
      <a className="adm-button adm-primary" href="#campaign">
       <ArrowLeft size={14}/><span>返回工作坊</span>
      </a>
     </div>
    </div>
   </header>

   <div className="adm-body">
    <div className="adm-subbar">
     {account ? (
      <div className="adm-drillbar">
       <button className="adm-button" onClick={()=>setAccount(null)}><ArrowLeft size={14}/>返回账号列表</button>
       <strong className="adm-selected-account">{account.name}</strong>
       <span className="adm-tag">个人用量明细</span>
      </div>
     ) : (
      <nav className="adm-tabs" aria-label="管理台导航" ref={navRef}>
       <span className="m-ind" aria-hidden="true"/>
       <button aria-pressed={view==='usage'} onClick={()=>selectView('usage')}>
        <Activity size={15}/>AI 费用与用量
       </button>
       <button aria-pressed={view==='accounts'} onClick={()=>selectView('accounts')}>
        <UsersRound size={15}/>账号管理
        {pendingCount>0 && <span className="adm-count-badge adm-numeric">{pendingCount}</span>}
       </button>
      </nav>
     )}

     <div className="adm-filter-row">
      {inUsage && (
       <label className="adm-select">
        <span className="adm-sr">工作坊工具</span>
        <select value={tool} onChange={e=>setTool(e.target.value)}>
         <option value="">全部工具</option>
         {toolKeys.map(key=><option value={key} key={key}>{tools[key]}</option>)}
        </select>
       </label>
      )}
      <Period days={days} changeDays={setDays}/>
     </div>
    </div>

    {inUsage ? (
     <UsageView
      key={account?.id||'overview'}
      version={version}
      refresh={refresh}
      days={days}
      account={account}
      tool={tool}
     />
    ) : (
     <AccountView
      operator={user}
      version={version}
      refresh={refresh}
      days={days}
      openUsage={setAccount}
      onPendingCount={setPendingCount}
     />
    )}
   </div>
  </main>
 );
}
