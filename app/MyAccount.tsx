import {useEffect,useRef,useState} from 'react';
import type {Account} from './Account';
import './my-account.css';
import MemberBinding from './MemberBinding';

const toolNames:Record<string,string>={calculator:'目标测算',briefing:'宣讲 / PPT',copydesk:'文案台',studio:'AI 创作室'};
const number=new Intl.NumberFormat('zh-CN');
type Counts={calls:number;input:number;output:number;measured:number};
type UsageRow=Counts & {tool:string};
const zero=():Counts=>({calls:0,input:0,output:0,measured:0});
function add(to:Counts,row:Counts){
 to.calls+=row.calls;to.input+=row.input;to.output+=row.output;to.measured+=row.measured;
}

async function thumbnail(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片。');
 const image=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=112;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('浏览器暂时无法处理图片。');
  const side=Math.min(image.width,image.height);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,112,112);
  ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,112,112);
  return canvas.toDataURL('image/jpeg',0.8);
 }finally{image.close()}
}

export default function MyAccount({user,membership}:{user:Account;membership:string}){
 const [nickname,setNickname]=useState(user.nickname||''),[avatar,setAvatar]=useState(user.avatar||'');
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const file=useRef<HTMLInputElement>(null);
 const [days,setDays]=useState(30),[series,setSeries]=useState<UsageRow[]|null>(null),[failure,setFailure]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const stop=new AbortController();setSeries(null);setFailure('');
  (async()=>{
   const r=await fetch('/api/auth/profile?days='+days,{headers:{'X-Workshop-Account':user.id},cache:'no-store',signal:stop.signal});
   const result=await r.json();if(!r.ok)throw Error(result.error||'无法读取用量。');
   if(!stop.signal.aborted)setSeries(result.series);
  })().catch(e=>{if(!stop.signal.aborted)setFailure(e.message||'无法读取用量。')});
  return ()=>stop.abort();
 },[days,user.id,retry]);
 async function choose(image?:File){
  if(!image)return;
  setBusy(true);setStatus('');
  try{setAvatar(await thumbnail(image));setStatus('头像已选好，保存后生效。')}catch(e){setStatus(e instanceof Error?e.message:'无法读取图片。')}finally{setBusy(false)}
 }
 async function save(event:React.FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/auth/profile',{method:'POST',headers:{'Content-Type':'application/json','X-Workshop-Account':user.id},body:JSON.stringify({nickname,avatar})});
   const result=await r.json();if(!r.ok)throw Error(result.error||'保存失败。');
   setNickname(result.nickname);setAvatar(result.avatar);window.dispatchEvent(new Event('workshop-profile'));setStatus('个人资料已保存。');
  }catch(e){setStatus(e instanceof Error?e.message:'保存失败，请重试。')}finally{setBusy(false)}
 }
 const totals=zero(),groups=new Map<string,Counts>();
 for(const row of series||[]){add(totals,row);const group=groups.get(row.tool)||zero();add(group,row);groups.set(row.tool,group)}
 return <main className="my-account">
  <h1>我的账号</h1>
  <section><h2>个人资料</h2><dl><dt>登录账号</dt><dd>{user.name}</dd><dt>营销部岗位</dt><dd>{membership}</dd></dl><MemberBinding account={user.id}/>
   <form onSubmit={save}><div className="profile-photo">{avatar?<img src={avatar} alt="当前头像"/>:<span aria-label="默认头像">{Array.from(nickname.trim()||user.name)[0]?.toUpperCase()}</span>}
    <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" aria-label="选择头像图片" onChange={e=>{const image=e.target.files?.[0];e.target.value='';void choose(image)}}/>
    <button type="button" disabled={busy} onClick={()=>file.current?.click()}>更换头像</button>{avatar&&<button type="button" disabled={busy} onClick={()=>{setAvatar('');setStatus('保存后恢复默认头像。')}}>恢复默认头像</button>}
   </div><label>昵称<input value={nickname} placeholder="使用登录账号作为显示名" maxLength={32} onChange={e=>{setNickname(e.target.value);setStatus('')}}/></label>
   <button className="profile-save" disabled={busy}>保存资料</button><span role="status">{status}</span></form>
  </section>
  <section><div className="profile-title"><h2>我的 Token 用量</h2><select aria-label="用量统计周期" value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,7,30,90].map(d=><option key={d} value={d}>{d===1?'今天':'近 '+d+' 天'}</option>)}</select></div>
  {failure?<p role="alert">{failure} <button onClick={()=>setRetry(v=>v+1)}>重试</button></p>:!series?<p role="status">正在读取用量…</p>:<>
   <div className="profile-stats">{[['已记录 Token',totals.input+totals.output],['输入 Token',totals.input],['输出 Token',totals.output],['模型调用',totals.calls]].map(([label,n])=><div key={label}><small>{label}</small><b>{number.format(Number(n))}</b></div>)}</div>
   {groups.size>0&&<table><thead><tr><th>工具</th><th>输入</th><th>输出</th><th>调用</th></tr></thead><tbody>{Array.from(groups,([key,v])=><tr key={key}><th>{toolNames[key]||key}</th><td>{number.format(v.input)}</td><td>{number.format(v.output)}</td><td>{number.format(v.calls)}</td></tr>)}</tbody></table>}
   <p>{totals.calls===0?'这段时间没有记录到模型调用。':'按北京时间统计，仅合计供应商已返回的 Token。'}{totals.calls>totals.measured&&' 其中 '+number.format(totals.calls-totals.measured)+' 次调用缺少输入 Token 计数。'}</p>
  </>}</section>
  <section className="profile-title"><div><h2>账号安全</h2><p>修改密码时需验证当前密码。成功后请保存新的恢复码。</p></div><a href="/login.html?mode=password">修改密码</a></section>
 </main>;
}
