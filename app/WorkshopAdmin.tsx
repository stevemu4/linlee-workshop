import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Activity,ArrowDownRight,ArrowLeft,ArrowUpRight,BarChart3,CalendarDays,ChevronLeft,ChevronRight,Coins,RefreshCw,Search,ShieldCheck,UsersRound,Wallet} from 'lucide-react';
import './workshop-admin.css';
import {DUR,Num,reducedMotion,useIndicator} from './motion';
import {teamRequest} from '../lib/team-client.mjs';
import type {Account} from './Account';

type Tool = 'calculator'|'copydesk'|'briefing';
type Totals = {calls:number;errors:number;priced:number;costMicros:number;measured:number;input:number;output:number};
type Series = Totals & {day:string;tool:Tool};
type UsageEvent = {at:number;tool:Tool;operation:string;accountName:string;model:string;outcome:string;durationMs:number;input:number|null;output:number|null;costMicros:number|null};
type Usage = {day:string;days:number;series:Series[];today?:Series[];events:UsageEvent[];hasNext:boolean;budgetCents?:number|null};
type User = {id:string;name:string;createdAt:number;disabled:boolean|number;isAdmin:boolean;usage?:Totals|null};
type Accounts = {counts:{total:number;disabled:number};users:User[];hasNext:boolean};
type AccessAction = 'suspend'|'enable'|'revoke';

const endpoint = '/api/admin/workshop';
const tools: Record<Tool,string> = {copydesk:'文案台',briefing:'宣讲 / PPT',calculator:'目标测算'};
const toolKeys = Object.keys(tools) as Tool[];
const operations: Record<string,string> = {plan:'读方案',write:'写候选',review:'模型复核',generate:'生成宣讲稿',extract:'分析方案',document:'生成目标文档'};
const actions: Record<AccessAction,{label:string;description:string}> = {
 suspend:{label:'停用账号',description:'该账号将立即退出，恢复后需重新登录。浏览器里的项目草稿会保留。'},
 enable:{label:'恢复账号',description:'恢复后，该账号可以使用原密码重新登录。'},
 revoke:{label:'强制退出',description:'该账号的所有现有会话都会失效。本人仍可使用原密码重新登录。'},
};
const integer = new Intl.NumberFormat('zh-CN');
const dateTime = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const dayFormat = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const yuan = (micros:number,digits=2) => '¥'+(micros/1000000).toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const sum = (rows:Totals[],key:keyof Totals) => rows.reduce((total,row)=>total+row[key],0);
const metricCost = (rows:Totals[]) => {
 const amount = sum(rows,'costMicros');
 return sum(rows,'calls') && !sum(rows,'priced') ? '—' : yuan(amount,amount>0&&amount<10000?4:2);
};
const dayMs = 86400000;
const ledgerStartDay = '2026-11-10';
type PeriodProps = {days:number;changeDays:(days:number)=>void};

function Period({days,changeDays}:PeriodProps){
 const ref=useRef<HTMLDivElement>(null);
 useIndicator(ref,'button[aria-pressed=true]',days);
 return <div className="adm-segment" aria-label="统计范围" ref={ref}><span className="m-ind" aria-hidden="true"/>{[1,7,30,90].map(n=><button key={n} aria-pressed={days===n} onClick={()=>changeDays(n)}>{n===1?'今日':`近 ${n} 天`}</button>)}</div>;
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
 // 刷新或换筛选时，先把上一份数据淡一点留着，新数据到了再换——不让整块变成"正在读取"再跳回来
 const last = useRef<T|undefined>(undefined);
 if(result?.key===key && result.data) last.current = result.data;
 useEffect(()=>{
  const controller = new AbortController();
  requestAdmin<T>(path,{signal:controller.signal}).then(data=>{
   if(!controller.signal.aborted)setResult({key,data});
  }).catch(error=>{
   if(!controller.signal.aborted)setResult({key,error:error.message});
  });
  return ()=>controller.abort();
 },[key,path]);
 if(result?.key===key) return result;
 return last.current ? {key,data:last.current,stale:true} as {key:string;data?:T;error?:string;stale?:boolean} : undefined;
}
const mutate = <T,>(body:unknown) => requestAdmin<T>('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

function Pages({page,next,change}:{page:number;next:boolean;change:(n:number)=>void}){
 if(page===1&&!next)return null;
 return <div className="adm-pages"><span>第 {page} 页</span><button aria-label="上一页" disabled={page===1} onClick={()=>change(page-1)}><ChevronLeft size={17}/></button><button aria-label="下一页" disabled={!next} onClick={()=>change(page+1)}><ChevronRight size={17}/></button></div>;
}
function Loading({error,retry}:{error?:string;retry:()=>void}){
 return <div className="adm-panel adm-message" role={error?'alert':'status'}>{error||'正在读取管理数据…'}{error&&<button className="adm-button" onClick={retry}>重试</button>}</div>;
}

function UsageChart({data}:{data:Usage}){
 const [metric,setMetric] = useState<'costMicros'|'calls'|'tokens'>('costMicros');
 const segRef = useRef<HTMLDivElement>(null);
 useIndicator(segRef,'button[aria-pressed=true]',metric);
 const end = Date.parse(data.day+'T00:00:00Z');
 const start = end-(data.days-1)*dayMs;
 const step = data.days>30?7:1;
 const formatDay = (time:number) => new Date(time).toISOString().slice(0,10);
 const amount = (rows:Totals[]) => metric==='tokens'?sum(rows,'input')+sum(rows,'output'):sum(rows,metric);
 const days = Array.from({length:Math.ceil(data.days/step)},(_,i)=>{
  const first = formatDay(start+i*step*dayMs);
  const last = formatDay(Math.min(end,start+((i+1)*step-1)*dayMs));
  const rows = data.series.filter(row=>row.day>=first && row.day<=last);
  return {first,last,rows,total:amount(rows)};
 });
 const highest = Math.max(1,...days.map(day=>day.total));
 return <section className="adm-panel adm-chart">
  <div className="adm-panel-head"><div><h2>用量趋势</h2><p>{step===1?'按北京时间统计':'按北京时间汇总，每 7 天一组'}</p></div><div className="adm-segment" ref={segRef}><span className="m-ind" aria-hidden="true"/>
   <button aria-pressed={metric==='costMicros'} onClick={()=>setMetric('costMicros')}>费用</button><button aria-pressed={metric==='tokens'} onClick={()=>setMetric('tokens')}>Token</button><button aria-pressed={metric==='calls'} onClick={()=>setMetric('calls')}>调用量</button>
  </div></div>
  <div className="adm-chart-body">
   <div className="adm-chart-grid" aria-hidden="true"><span/><span/><span/><span/></div>
   <div className="adm-bars" style={{gridTemplateColumns:`repeat(${days.length},minmax(0,1fr))`}}>{days.map(({first,last,rows,total},index)=>{
    const label = first.slice(5).replace('-','/');
    const period = first===last?label:label+' 至 '+last.slice(5).replace('-','/');
    const untracked = last<ledgerStartDay && !rows.length;
    const value = untracked?'台账尚未启用':metric==='costMicros'?metricCost(rows):integer.format(total)+(metric==='calls'?' 次':' Token');
    return <div key={first} className="adm-bar-slot" title={`${period} · ${value}`} aria-label={`${period}，${value}`} role="img">
     <div className="adm-bar-stack">{total?toolKeys.map(tool=>{
      const toolAmount = amount(rows.filter(row=>row.tool===tool));
      return toolAmount>0&&<span className={`adm-fill-${tool}`} key={tool} style={{height:`${100*toolAmount/highest}%`}}/>;
     }):!untracked&&<span className="adm-bar-zero"/>}</div>
     <span className="adm-bar-date">{days.length<=7 || index===0 || index===days.length-1 || (index+1)%(step===7?3:7)===0 ? label : ''}</span>
    </div>;
   })}</div>
  </div>
  <div className="adm-legend">{toolKeys.map(tool=><span key={tool}><i className={`adm-fill-${tool}`}/>{tools[tool]}</span>)}</div>
 </section>;
}

function Budget({today:rows,budgetCents,refresh}:{today:Series[];budgetCents:number|null;refresh:()=>void}){
 const [value,setValue] = useState(budgetCents===null?'':String(budgetCents/100));
 const [busy,setBusy] = useState(false),[error,setError] = useState('');
 const today = sum(rows,'costMicros');
 const unpriced = sum(rows,'calls')-sum(rows,'priced');
 const budgetMicros = budgetCents === null ? null : budgetCents * 10000;
 const percent = budgetMicros ? Math.round(today/budgetMicros*100) : 0;
 async function save(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');
  try{await mutate({action:'budget',cents:value.trim()?Math.round(Number(value)*100):null});refresh()}
  catch(error){setError((error as Error).message)}finally{setBusy(false)}
 }
 return <section className="adm-panel adm-budget">
  <div className="adm-panel-head"><div><h2>今日预算提醒</h2><p>按北京时间每日统计</p></div><Wallet size={19}/></div>
  <div className="adm-budget-numbers"><strong>{metricCost(rows)}</strong><span>{budgetMicros===null?'未设提醒':' / '+yuan(budgetMicros)}</span></div>
  <progress aria-label="今日估算费用占提醒线的比例" className={percent>=100?'over':''} value={Math.min(percent,100)} max={100}/>
  <p className={percent>=100?'adm-budget-warn':'adm-muted'}>{budgetCents===null?'设置金额后，在这里查看每日费用进度。':percent>=100?'今日估算费用已达提醒线。':`已计价调用占提醒线的 ${percent}%。`}{unpriced>0&&` 另有 ${unpriced} 次未计价。`}</p>
  <form onSubmit={save} className="adm-budget-form"><label htmlFor="adm-budget-amount">每日提醒金额（元）</label>
   <div><input id="adm-budget-amount" type="number" min="0.01" max="100000" step="0.01" value={value} onChange={e=>setValue(e.target.value)} placeholder="留空关闭提醒"/><button className="adm-button adm-primary" disabled={busy}>{busy?'保存中':'保存'}</button></div>
   <small>提醒显示在管理台，AI 调用照常运行。</small>{error&&<p role="alert" className="adm-error">{error}</p>}
  </form>
 </section>;
}

function UsageView({version,refresh,days,changeDays,account,back}:{version:number;refresh:()=>void;account:User|null;back:()=>void}&PeriodProps){
 const [tool,setTool] = useState(''),[page,setPage] = useState(1);
 const result = useAdminData<Usage>(`?days=${days}&tool=${tool}&page=${page}`+(account?'&accountId='+encodeURIComponent(account.id):''),version);
 const data = result?.data;
 const calls = data ? sum(data.series,'calls') : 0;
 const unpriced = data ? calls-sum(data.series,'priced') : 0;
 return <>
  <div className="adm-view-head"><div><span className="adm-kicker">MODEL OPERATIONS</span><h2>{account?'账号用量明细':'AI 费用与用量'}</h2>{account&&<p className="adm-selected-account">{account.name}</p>}</div><div className="adm-filter-row">
   {account&&<button className="adm-button" onClick={back}><ArrowLeft size={14}/>返回账号列表</button>}
   <label className="adm-select"><span className="adm-sr">工作坊工具</span><select value={tool} onChange={e=>{setTool(e.target.value);setPage(1)}}><option value="">全部工具</option>{toolKeys.map(key=><option value={key} key={key}>{tools[key]}</option>)}</select></label>
   <Period days={days} changeDays={n=>{setPage(1);changeDays(n)}}/>
  </div></div>
  {!data?<Loading error={result?.error} retry={refresh}/>:<>
   <div className={`adm-metrics ${(result as {stale?:boolean})?.stale?'adm-stale':''}`}>
    <article className="adm-stat adm-stat-feature"><span>估算费用 <Coins size={17}/></span><strong><Num value={sum(data.series,'costMicros')}>{metricCost(data.series)}</Num></strong><small>{unpriced?`${integer.format(unpriced)} 次调用未计入估算`:'人民币 · 按峰时单价估算'}</small></article>
    <article className="adm-stat"><span>模型调用 <Activity size={17}/></span><strong><Num value={calls}>{integer.format(calls)}</Num></strong><small>{integer.format(sum(data.series,'errors'))} 次连接或接口异常</small></article>
    <article className="adm-stat"><span>输入 Token <ArrowDownRight size={17}/></span><strong>{sum(data.series,'measured')||!calls?integer.format(sum(data.series,'input')):'—'}</strong><small>{integer.format(sum(data.series,'measured'))} 次有用量回执</small></article>
    <article className="adm-stat"><span>输出 Token <ArrowUpRight size={17}/></span><strong>{sum(data.series,'measured')||!calls?integer.format(sum(data.series,'output')):'—'}</strong><small>模型返回的输出量</small></article>
   </div>
   <div className={`adm-analysis${account?' adm-analysis-single':''}`}><UsageChart data={data}/>{!account&&data.today&&<Budget today={data.today} budgetCents={data.budgetCents??null} refresh={refresh}/>}</div>
   <section className="adm-panel adm-table-panel"><div className="adm-panel-head"><div><h2>调用明细</h2><p>逐次记录工作坊发起的模型调用 · 保留 90 天</p></div><CalendarDays size={18}/></div>
    {data.events.length?<div className="adm-table-scroll"><table><thead><tr><th>时间</th><th>账号</th><th>工具与操作</th><th>模型</th><th>模型响应</th><th>输入 / 输出</th><th>耗时</th><th>估算费用</th></tr></thead><tbody>
     {data.events.map((row,index)=><tr key={row.at+'-'+index}>
      <td>{dateTime.format(row.at)}</td><td className="adm-account-name">{row.accountName}</td><td><b>{tools[row.tool]}</b><small>{operations[row.operation]||row.operation}</small></td><td>{row.model}</td>
      <td><span className={`adm-pill ${row.outcome==='response'?'good':'off'}`}>{row.outcome==='response'?'已返回':row.outcome==='http-error'?'接口异常':'连接异常'}</span></td>
      <td className="adm-numeric">{row.input===null||row.output===null?'—':integer.format(row.input)+' / '+integer.format(row.output)}</td><td className="adm-numeric">{(row.durationMs/1000).toFixed(1)} s</td><td className="adm-numeric">{row.costMicros===null?'—':yuan(row.costMicros,4)}</td>
     </tr>)}
    </tbody></table></div>:<div className="adm-empty"><BarChart3 size={23}/><b>这个时段暂无调用记录</b><span>工作坊用量台账于 {ledgerStartDay} 启用。</span></div>}
    <Pages page={page} next={data.hasNext} change={setPage}/>
   </section>
   <p className="adm-footnote">费用按已识别的 DeepSeek 官方峰时单价估算，实际扣费以供应商账单为准。<a href="https://api-docs.deepseek.com/zh-cn/quick_start/pricing/" target="_blank" rel="noreferrer">查看计价规则 ↗</a></p>
  </>}
 </>;
}

function AccessDialog({target,close,done}:{target:{user:User;action:AccessAction};close:()=>void;done:(message:string)=>void}){
 const dialog = useRef<HTMLDialogElement>(null);
 const [busy,setBusy] = useState(false),[error,setError] = useState(''),[closing,setClosing] = useState(false);
 const dismiss = () => {setClosing(true);setTimeout(()=>dialog.current?.close(),reducedMotion()?0:DUR.fast)};
 useEffect(()=>{dialog.current?.showModal()},[]);
 async function confirm(event:FormEvent){
  event.preventDefault();setBusy(true);setError('');
  try{await mutate({action:target.action,id:target.user.id,name:target.user.name});done(actions[target.action].label+'成功。')}
  catch(error){setError((error as Error).message);setBusy(false)}
 }
 return <dialog ref={dialog} className="adm-dialog" data-closing={closing||undefined} aria-labelledby="adm-confirm-title" onClose={close} onCancel={e=>{e.preventDefault();if(!busy)dismiss()}}>
  <form onSubmit={confirm}><span className="adm-kicker">ACCOUNT ACCESS</span><h2 id="adm-confirm-title">{actions[target.action].label}</h2><p className="adm-dialog-name">{target.user.name}</p><p>{actions[target.action].description}</p>
  {error&&<p role="alert" className="adm-error">{error}</p>}
  <div><button type="button" className="adm-button" disabled={busy} autoFocus onClick={dismiss}>取消</button><button className={`adm-button ${target.action==='enable'?'adm-primary':'adm-danger'}`} disabled={busy}>{busy?'处理中…':'确认'+actions[target.action].label}</button></div></form>
 </dialog>;
}

type BindingRequest={title:string;account:string;name:string;person:string;ticket:string};
function AccountView({operator,version,refresh,days,changeDays,openUsage}:{operator:Account;version:number;refresh:()=>void;openUsage:(user:User)=>void}&PeriodProps){
 const [team,setTeam]=useState<{requests:BindingRequest[];members:{account:string;person:string}[];people:{id:string;title:string;role:string}[]}>();
 const [seats,setSeats]=useState<Record<string,string>>({});
 function seatLabel(id:string){
  const p=team?.people.find(p=>p.id===id);
  if(!p||!team)return '';
  const same=team.people.filter(other=>other.title===p.title);
  return same.length>1?p.title+' · '+(same.findIndex(other=>other.id===id)+1):p.title;
 }
 const [binding,setBinding]=useState(false);
 useEffect(()=>{let live=true;teamRequest(operator.id,'?view=members').then(value=>{if(live)setTeam(value)}).catch(e=>{if(live)setMessage(e.message)});return ()=>{live=false}},[operator.id,version]);
 async function bind(u:User,person:string,expected:string|null){
  setBinding(true);
  try{await teamRequest(operator.id,'',{op:'bind',account:u.id,name:u.name,person:person||null,expected});setMessage('已更新 '+u.name+' 的营销部访问权限。');refresh();}
  catch(e){setMessage((e as Error).message);refresh();}
  finally{setBinding(false);}
 }
 async function review(req:BindingRequest,decision:'approve'|'decline'){
  setBinding(true);
  try{await teamRequest(operator.id,'',{op:'reviewBinding',account:req.account,ticket:req.ticket,decision,seat:seats[req.ticket]||null});setMessage((decision==='approve'?'已通过 ':'已驳回 ')+req.name+' 的绑定申请。')}
  catch(e){setMessage((e as Error).message)}
  finally{setBinding(false);refresh()}
 }
 const [search,setSearch] = useState(''),[query,setQuery] = useState(''),[status,setStatus] = useState(''),[page,setPage] = useState(1);
 const [target,setTarget] = useState<{user:User;action:AccessAction}|null>(null);
 const [message,setMessage] = useState('');
 const result = useAdminData<Accounts>(`?view=accounts&q=${encodeURIComponent(query)}&status=${status}&page=${page}&days=${days}`,version);
 const data = result?.data;
 function searchAccounts(event:FormEvent){event.preventDefault();setPage(1);setQuery(search.trim())}
 return <>
  <div className="adm-view-head"><div><span className="adm-kicker">WORKSPACE ACCESS</span><h2>账号管理</h2></div><Period days={days} changeDays={n=>{setPage(1);changeDays(n)}}/></div>
  {data&&<div className="adm-metrics adm-account-metrics">
   <article className="adm-stat adm-stat-feature"><span>注册账号 <UsersRound size={17}/></span><strong>{integer.format(data.counts.total)}</strong><small>工作坊账号总数</small></article>
   <article className="adm-stat"><span>可登录 <ShieldCheck size={17}/></span><strong>{integer.format(data.counts.total-data.counts.disabled)}</strong><small>状态正常的账号</small></article>
   <article className="adm-stat"><span>已停用 <Activity size={17}/></span><strong>{integer.format(data.counts.disabled)}</strong><small>可随时恢复登录权限</small></article>
  </div>}
  {Boolean(team?.requests?.length)&&<section className="adm-panel adm-table-panel"><div className="adm-panel-head"><h2>待审核的岗位申请</h2></div><div className="adm-table-scroll"><table><thead><tr><th>申请账号</th><th>岗位</th><th>项目分工</th><th>操作</th></tr></thead><tbody>{team?.requests.map(req=><tr key={req.ticket}><td>{req.name}</td><td>{req.title}</td><td><select aria-label={req.name+' 的项目分工'} value={seats[req.ticket]||''} onChange={e=>setSeats({...seats,[req.ticket]:e.target.value})}><option value="">新岗位</option>{team.people.filter(p=>p.role===req.title&&!team.members.some(m=>m.person===p.id)).map(p=><option key={p.id} value={p.id}>承接已有分工 · {seatLabel(p.id)}</option>)}</select></td><td><button className="adm-button" disabled={binding} onClick={()=>void review(req,'approve')}>通过</button> <button className="adm-button" disabled={binding} onClick={()=>void review(req,'decline')}>驳回</button></td></tr>)}</tbody></table></div></section>}
  <section className="adm-panel adm-table-panel"><div className="adm-panel-head adm-accounts-head"><div><h2>注册账号</h2><p>工作坊用量台账于 {ledgerStartDay} 启用，按北京时间统计。费用按人民币估算。</p></div>
   <form className="adm-filter-row" onSubmit={searchAccounts}><label className="adm-search"><Search size={16}/><span className="adm-sr">搜索账号</span><input placeholder="搜索账号" value={search} maxLength={200} onChange={e=>{setSearch(e.target.value);if(!e.target.value){setQuery('');setPage(1)}}}/></label><button className="adm-button">搜索</button>
    <label className="adm-select"><span className="adm-sr">账号状态</span><select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">全部状态</option><option value="enabled">可登录</option><option value="disabled">已停用</option></select></label></form></div>
   {message&&<p role="status" className="adm-notice" key={message}>{message}</p>}
   {!data?<Loading error={result?.error} retry={refresh}/>:data.users.length?<div className="adm-table-scroll"><table><thead><tr><th>账号</th><th>注册日期</th><th>角色</th><th>营销部共享权限</th><th>状态</th><th>Token</th><th>估算费用</th><th>操作</th></tr></thead><tbody>{data.users.map(user=><tr key={user.id}>
    <td className="adm-account-name"><b>{user.name}</b></td><td>{dayFormat.format(user.createdAt)}</td><td>{user.isAdmin?<span className="adm-pill admin"><ShieldCheck size={13}/>管理员</span>:'成员'}</td>
    <td><select aria-label={user.name+' 的营销部成员绑定'} disabled={!team||binding} value={team?.members.find(m=>m.account===user.id)?.person||''} onChange={e=>void bind(user,e.target.value,team?.members.find(m=>m.account===user.id)?.person||null)}><option value="">{user.isAdmin?'管理员 · 未绑定成员':'未授权'}</option>{team?.people.map(p=><option key={p.id} value={p.id} disabled={team.members.some(m=>m.person===p.id&&m.account!==user.id)}>{seatLabel(p.id)}</option>)}</select></td>
    <td><span className={`adm-pill ${user.disabled?'off':'good'}`}>{user.disabled?'已停用':'可登录'}</span></td>
    <td className="adm-numeric">{user.usage===undefined?'—':!user.usage?<>0<small>暂无调用</small></>:<>
     <b>{user.usage.measured?integer.format(user.usage.input+user.usage.output):'—'}</b>
     <small>{user.usage.measured?`入 ${integer.format(user.usage.input)} · 出 ${integer.format(user.usage.output)}`:'暂无用量回执'}</small>
     <small>{integer.format(user.usage.calls)} 次调用{user.usage.measured>0&&user.usage.measured<user.usage.calls?` · ${user.usage.calls-user.usage.measured} 次无回执`:''}</small>
    </>}</td>
    <td className="adm-numeric"><b>{user.usage===undefined?'—':metricCost(user.usage?[user.usage]:[])}</b>{user.usage&&user.usage.calls>user.usage.priced&&<small>{user.usage.calls-user.usage.priced} 次未计价</small>}</td>
    <td><div className="adm-row-actions">
     <button className="adm-button adm-usage-link" onClick={()=>openUsage(user)}>查看用量</button>
     {!user.isAdmin&&<>{!user.disabled&&<button className="adm-button" onClick={()=>setTarget({user,action:'revoke'})}>强制退出</button>}
     <button className="adm-button" onClick={()=>setTarget({user,action:user.disabled?'enable':'suspend'})}>{user.disabled?'恢复':'停用'}</button></>}
    </div></td>
   </tr>)}</tbody></table></div>:<div className="adm-empty"><UsersRound size={23}/><b>没有匹配的账号</b><span>可清空搜索或切换账号状态。</span></div>}
   {data&&<Pages page={page} next={data.hasNext} change={setPage}/>}
  </section>
  {target&&<AccessDialog target={target} close={()=>setTarget(null)} done={notice=>{setMessage(notice);setTarget(null);refresh()}}/>}
 </>;
}

export default function WorkshopAdmin({user}:{user:Account}){
 const [view,setView] = useState<'usage'|'accounts'>('usage'),[version,setVersion] = useState(0);
 const [days,setDays] = useState(7),[account,setAccount] = useState<User|null>(null),[spin,setSpin] = useState(0);
 const refresh = ()=>setVersion(n=>n+1);
 function selectView(next:'usage'|'accounts'){setAccount(null);setView(next)}
 const navRef = useRef<HTMLElement>(null);
 useIndicator(navRef,'button[aria-pressed=true]',view);
 return <main className="workshop-admin">
  <header className="adm-hero">
   <div className="adm-hero-copy"><span className="adm-kicker"><span/> LINLEE WORKSHOP / ADMIN</span><h1>工作坊管理台</h1><p>查看 AI 消耗与预算，管理工作坊的账号权限。</p></div>
   <div className="adm-hero-side"><a href="#campaign"><ArrowLeft size={15}/>返回工作坊</a><span><ShieldCheck size={15}/>管理员访问</span></div>
  </header>
  <div className="adm-navigation"><nav aria-label="管理台导航" ref={navRef}><span className="m-ind" aria-hidden="true"/>
   <button aria-pressed={view==='usage'} onClick={()=>selectView('usage')}><Activity size={17}/>AI 费用</button>
   <button aria-pressed={view==='accounts'} onClick={()=>selectView('accounts')}><UsersRound size={17}/>账号管理</button>
  </nav><button className="adm-button adm-refresh" onClick={()=>{setSpin(n=>n+1);refresh()}}><RefreshCw size={15} key={spin} className={spin?'adm-spin-once':undefined}/>刷新数据</button></div>
  {view==='usage'||account?<UsageView key={account?.id||'overview'} version={version} refresh={refresh} days={days} changeDays={setDays} account={account} back={()=>setAccount(null)}/>
   :<AccountView operator={user} version={version} refresh={refresh} days={days} changeDays={setDays} openUsage={setAccount}/>}
 </main>;
}

