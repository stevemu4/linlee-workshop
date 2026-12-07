import {useEffect,useRef,useState} from 'react';
import {Check,LoaderCircle,AlertCircle} from 'lucide-react';
export type TaskState={kind:'generate'|'export';stage:number;started:number;ended?:number;status:'running'|'done'|'error';detail:string;percent?:number};
export default function TaskProgress({task}:{task:TaskState}){
 const panel=useRef<HTMLElement>(null);
 useEffect(()=>{panel.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'})},[task.started]);
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{setNow(Date.now());if(task.status!=='running')return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[task.started,task.status]);
 const elapsed=Math.max(0,Math.floor(((task.ended||now)-task.started)/1000)),running=task.status==='running';
 const steps=task.kind==='generate'?['AI 归纳方案','整理宣讲页面','校验并保存']:['加载模板','编排页面与配图','打包下载文件'];
 return <section ref={panel} className={`read-progress task-progress ${running?'is-running':task.status==='done'?'is-complete':'has-warning'}`} aria-label={task.kind==='generate'?'PPT 生成进度':'PPT 下载进度'} aria-busy={running}>
 <div className="read-progress-heading"><span className="read-progress-icon">{running?<LoaderCircle size={19} className="spin"/>:task.status==='done'?<Check size={19}/>:<AlertCircle size={19}/>}</span><div role="status"><strong>{running?(task.kind==='generate'?'正在生成宣讲 PPT':'正在准备 PPT 下载'):task.status==='done'?(task.kind==='generate'?'宣讲内容已生成':'PPT 已准备好，已发起下载'):'本次处理未完成'}</strong><p>{task.detail}</p></div><span className="read-progress-time">{running?'已用时':'用时'} {elapsed} 秒</span></div>
 <div className="task-steps">{steps.map((s,i)=><div key={s} className={task.status==='done'||i<task.stage?'done':i===task.stage?'current':''}><span>{task.status==='done'||i<task.stage?<Check size={12}/>:i+1}</span>{s}</div>)}</div>
 <div className="read-progress-track" role="progressbar" aria-label="当前阶段进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={task.status==='done'?100:task.percent} aria-valuetext={task.detail}>{task.percent!==undefined||task.status==='done'?<span style={{width:`${task.status==='done'?100:task.percent}%`}}/>:running?<i style={{left:0,width:'100%'}}/>:null}</div>
 <div className="read-progress-caption"><span>{running&&task.kind==='generate'&&task.stage===0?(elapsed>=60?'仍在等待 AI 返回，复杂方案可能耗时较长。':'AI 正在归纳正文与图片说明，请保持页面打开。'):task.status==='error'?'原有资料与已生成页面保留，可重试。':running?'正在处理，请保持页面打开。':'可继续校对或下载。'}</span><span>{running&&task.kind==='generate'&&task.stage===0?`等待上限剩余 ${Math.max(0,125-elapsed)} 秒（非完成倒计时）`:task.percent!==undefined?`${Math.floor(task.percent)}%`:''}</span></div>
 </section>
}
