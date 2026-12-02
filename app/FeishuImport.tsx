import {loadFeishuImages} from '../lib/feishu-client.mjs';
import {useEffect,useState} from 'react';
import {Link2,Check,LoaderCircle,LogOut,ArrowRight,RotateCw,X,FileText,AlertCircle} from 'lucide-react';
type LinkedDoc={url:string;title:string;section?:string};
export type ImportResult={title:string;url:string;text:string;readAt:string;tableCount:number;imageCount:number;warnings:string[];revision?:number;assets?:any[];importedImageCount?:number;failedImageCount?:number;embeddedTableCount?:number;failedEmbeddedCount?:number;links?:LinkedDoc[];section?:string};
type ReadItem={url:string;title:string;state:'waiting'|'reading'|'images'|'done'|'warning'|'error'|'skipped';detail:string;imagesDone?:number;imagesTotal?:number;chars?:number;tables?:number;images?:number};
type ReadBatch={items:ReadItem[];running:boolean;started:number};
type Props={link:string;disabled:boolean;onLink:(link:string)=>void;onBusy:(value:string)=>void;onError:(value:string)=>void;onImported:(data:ImportResult)=>boolean;onRemove:(url:string)=>void;imports:ImportResult[]};
// 从输入框里拆出所有飞书链接（换行、空格、逗号分隔都可以）。
export function splitLinks(value:string){return [...new Set(String(value).split(/[\s,，;；]+/).map(x=>x.trim()).filter(x=>/^https:\/\/[^/]*feishu\.cn\//.test(x)))]}
const key=(url:string)=>url.replace(/[?#].*$/,'').replace(/\/$/,'');
export default function FeishuImport({link,disabled,onLink,onBusy,onError,onImported,onRemove,imports}:Props){
 const [session,setSession]=useState<{configured:boolean;connected:boolean;mediaReady?:boolean}|null>(null),[checking,setChecking]=useState(true);
 const [batch,setBatch]=useState<ReadBatch|null>(null),[elapsed,setElapsed]=useState(0);
 useEffect(()=>{if(!batch?.running)return;const tick=()=>setElapsed(Math.floor((Date.now()-batch.started)/1000));tick();const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer)},[batch?.running,batch?.started]);
 async function check(){try{const r=await fetch('/api/feishu/session',{cache:'no-store'});if(!r.ok)throw new Error();setSession(await r.json())}catch{setSession(null)}finally{setChecking(false)}}
 useEffect(()=>{void check()},[]);
 async function connect(){onBusy('正在打开飞书授权');onError('');try{const r=await fetch('/api/feishu/login',{method:'POST'}),data=await r.json();if(!r.ok)throw new Error(data.error||'暂时无法连接飞书。');window.location.assign(data.url)}catch(e:any){onError(e.message);onBusy('')}}
 async function disconnect(){onBusy('正在断开飞书');try{const r=await fetch('/api/feishu/logout',{method:'POST'});if(!r.ok)throw new Error('断开失败，请重试。');setSession({configured:true,connected:false})}catch(e:any){onError(e.message)}finally{onBusy('')}}
 // 逐份读取：一份失败不影响其他文档，最后统一提示。
 async function read(urls:string[]){
  if(!urls.length){onError('没有识别到飞书链接，请粘贴 https://…feishu.cn/docx/… 或 /wiki/… 地址。');return}
  if(batch?.running)return;
  onError('');const failed:string[]=[];
  setBatch({started:Date.now(),running:true,items:urls.map((url,i)=>({url,title:imports.find(x=>key(x.url)===key(url))?.title||`文档 ${i+1}`,state:'waiting',detail:'等待读取'}))});
  const progress=(i:number,patch:Partial<ReadItem>)=>setBatch(prev=>prev?{...prev,items:prev.items.map((item,n)=>n===i?{...item,...patch}:item)}:prev);
  try{
   for(const [i,url] of urls.entries()){
    const label=`第 ${i+1}/${urls.length} 份`;
    onBusy(`正在读取飞书文档${label}`);
    progress(i,{state:'reading',detail:'正在读取正文与表格…'});
    try{
     const r=await fetch('/api/feishu/document',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:AbortSignal.timeout(95000)}),data=await r.json();
     if(r.status===401){setSession({configured:true,connected:false});throw new Error(data.error||'飞书授权已失效，请重新连接。')}
     if(!r.ok)throw new Error(data.error||'读取失败。');
     const total=data.assets?.length||0;
     progress(i,{title:data.title,state:total?'images':'reading',detail:total?`正在下载配图 0 / ${total}`:'正在加入项目…',imagesDone:0,imagesTotal:total});
     const result=await loadFeishuImages(data,(done:number,total:number)=>{
      onBusy(`正在读取${label}配图 ${done}/${total}`);
      progress(i,{imagesDone:done,imagesTotal:total,detail:`正在下载配图 ${done} / ${total}`});
     });
     if(!onImported(result)){progress(i,{state:'skipped',detail:'已取消加入，原有资料保留'});continue}
     const summary=`${result.text.length.toLocaleString()} 字 · ${result.tableCount||0} 张表格 · ${result.importedImageCount||0} 张配图`;
     progress(i,{state:result.warnings?.length?'warning':'done',detail:summary,chars:result.text.length,tables:result.tableCount||0,images:result.importedImageCount||0});
    }catch(e:any){const message=e.name==='TimeoutError'?'读取超时，请重试':e.message||'读取失败，请重试';failed.push(`${url.slice(0,60)}…：${message}`);progress(i,{state:'error',detail:message});if(String(message).includes('授权')){for(let j=i+1;j<urls.length;j++)progress(j,{state:'skipped',detail:'等待重新连接飞书后读取'});break}}
   }
  }finally{onBusy('');setBatch(prev=>prev?{...prev,running:false}:prev)}
  if(failed.length)onError(`${failed.length} 份文档未读取，已读取的内容已保留。\n${failed.join('\n')}`);
 }
 const successful=batch?.items.filter(x=>x.state==='done'||x.state==='warning').length||0;
 const settled=batch?.items.filter(x=>!['waiting','reading','images'].includes(x.state)).length||0;
 const allGood=!!batch&&!batch.running&&batch.items.every(x=>x.state==='done');
 const active=batch?.items.findIndex(x=>x.state==='reading'||x.state==='images')??-1;

 const urls=splitLinks(link),imported=new Set(imports.map(x=>key(x.url)));
 const linked=[...new Map(imports.flatMap(x=>(x.links||[]).map(l=>[key(l.url),{...l,from:x.title}] as [string,LinkedDoc&{from:string}]))).values()].filter(l=>!imported.has(key(l.url)));
 return <div className="feishu-import"><div className="feishu-heading"><div><Link2 size={18}/><strong>从飞书文档开始</strong></div>{session?.connected?<span className="connected"><Check size={13}/>飞书已连接{!session.mediaReady&&<button className="text-button" disabled={disabled} onClick={connect}>补充图表授权</button>}<button className="icon" title="断开当前浏览器的飞书连接" aria-label="断开飞书连接" disabled={disabled} onClick={disconnect}><LogOut size={14}/></button></span>:<button className="button secondary compact" disabled={disabled||checking||!session?.configured} onClick={connect}>{checking?<LoaderCircle size={14} className="spin"/>:null}连接飞书</button>}</div>
 <p>营销方案、项目信息包、订货通知、陈列标准、传播排期……有宣讲信息的飞书文档都可以放进来，每行一个链接。生成时会综合所有文档提取内容。</p>
 <label className="sr-only" htmlFor="feishu-link">飞书文档链接</label>
 <div className="feishu-link-row multi"><textarea id="feishu-link" rows={Math.min(5,Math.max(2,link.split('\n').length))} placeholder={'https://你的企业.feishu.cn/wiki/…（营销方案）\nhttps://你的企业.feishu.cn/docx/…（项目信息包）'} value={link} maxLength={4000} disabled={disabled} onChange={e=>onLink(e.target.value)}/><button className="button primary compact" disabled={disabled||!session?.connected||!urls.length} onClick={()=>void read(urls)}>{batch?.running?<><LoaderCircle size={15} className="spin"/>正在读取…</>:<>{urls.length>1?`读取 ${urls.length} 份文档`:'读取文档'}<ArrowRight size={15}/></>}</button></div>
 {batch&&<section className={`read-progress ${batch.running?'is-running':allGood?'is-complete':'has-warning'}`} aria-label="飞书读取进度" aria-busy={batch.running}>
  <div className="read-progress-heading"><span className="read-progress-icon">{batch.running?<LoaderCircle size={19} className="spin"/>:allGood?<Check size={19}/>:<AlertCircle size={19}/>}</span><div role="status" aria-live="polite"><strong>{batch.running?`正在读取第 ${Math.max(1,active+1)} / ${batch.items.length} 份文档`:allGood?'资料读取完成':successful===batch.items.length?'读取完成，有内容需检查':'本次读取已结束，部分资料未加入'}</strong><p>{batch.running?'正文、表格和配图会依次加入项目，请保持页面打开。':`${successful} 份已加入项目 · ${batch.items.reduce((n,x)=>n+(x.chars||0),0).toLocaleString()} 字 · ${batch.items.reduce((n,x)=>n+(x.tables||0),0)} 张表格 · ${batch.items.reduce((n,x)=>n+(x.images||0),0)} 张配图`}</p></div><span className="read-progress-time">{batch.running?'已用时':'用时'} {elapsed<60?`${elapsed} 秒`:`${Math.floor(elapsed/60)} 分 ${elapsed%60} 秒`}</span></div>
  <div className="read-progress-track" role="progressbar" aria-label="文档处理进度" aria-valuemin={0} aria-valuemax={batch.items.length} aria-valuenow={settled} aria-valuetext={`已处理 ${settled} 份，共 ${batch.items.length} 份；成功加入 ${successful} 份`}><span style={{width:`${settled/batch.items.length*100}%`}}/>{batch.running&&<i style={{left:`${settled/batch.items.length*100}%`,width:`${100/batch.items.length}%`}}/>}</div>
  <div className="read-progress-caption"><span>{batch.running?`已加入 ${successful} / ${batch.items.length} 份`:'可在下方检查正文和配图'}{batch.running&&elapsed>=30?' · 图片较多时会稍久，请耐心等待':''}</span><span>{allGood?'全部完成':batch.running?'读取中':'读取结束'}</span></div>
  <ol className="read-progress-list">{batch.items.map((item,i)=><li key={`${i}-${item.url}`} className={`read-item ${item.state}`}><span className="read-item-icon">{item.state==='done'?<Check size={14}/>:['warning','error'].includes(item.state)?<AlertCircle size={14}/>:['reading','images'].includes(item.state)?<LoaderCircle size={14} className="spin"/>:<span>{String(i+1).padStart(2,'0')}</span>}</span><div><strong title={item.url}>{item.title}</strong><p>{item.detail}</p>{item.state==='images'&&!!item.imagesTotal&&<progress aria-label={`${item.title}配图处理进度`} value={item.imagesDone} max={item.imagesTotal}/>}{item.state==='warning'&&<small>部分内容未完整读取，请查看下方文档提示。</small>}</div><span className="read-item-state">{{waiting:'等待',reading:'读取中',images:'配图中',done:'已加入',warning:'需检查',error:'未成功',skipped:'未加入'}[item.state]}</span></li>)}</ol>
 </section>}
 {!checking&&!session&&<div className="feishu-hint">连接状态暂时无法获取。<button className="text-button" onClick={()=>{setChecking(true);void check()}}>重试</button></div>}
 {!checking&&session&&!session.configured&&<div className="feishu-hint">飞书接入正在配置；你仍可上传文件或粘贴正文。</div>}
 {session?.configured&&!session.connected&&<div className="feishu-hint">首次使用请先连接飞书，授权后会回到当前项目。</div>}
 {!!imports.length&&<div className="feishu-docs"><div className="feishu-docs-title">已读取 {imports.length} 份文档</div>{imports.map(doc=><div className="feishu-result" key={doc.url}>
  <div className="feishu-doc-row"><strong><FileText size={14}/>{doc.title}</strong><span className="feishu-doc-actions"><button className="icon" title="重新读取" aria-label={`重新读取${doc.title}`} disabled={disabled||!session?.connected} onClick={()=>void read([doc.url])}><RotateCw size={13}/></button><button className="icon" title="从项目中移除" aria-label={`移除${doc.title}`} disabled={disabled} onClick={()=>onRemove(doc.url)}><X size={14}/></button></span></div>
  <span>读取于 {new Date(doc.readAt).toLocaleString('zh-CN')} · {doc.text.length.toLocaleString()} 字 · {doc.tableCount} 张表格（含 {doc.embeddedTableCount||0} 张内嵌表格） · {doc.importedImageCount||0} 张配图</span>
  {doc.warnings?.map((w,i)=><p key={i}>{w}</p>)}
  {!!doc.assets?.length&&<details className="imported-images"><summary>查看配图（{doc.importedImageCount||0}/{doc.assets.length}）</summary><div>{doc.assets.map((a:any)=><figure key={a.id}>{a.image?<img loading="lazy" src={a.image} alt={a.context}/>:<span>未读取</span>}<figcaption>{a.context}</figcaption></figure>)}</div></details>}
 </div>)}<small className="feishu-docs-note">正文已合并到下方，图表随项目保存在本机。原文更新后点「重新读取」。</small></div>}
 {!!linked.length&&<div className="feishu-linked"><div><strong>文档里还引用了 {linked.length} 份飞书文档</strong><small>宣讲需要的订货、陈列、排期信息常在这些文档里，确认有用再读。</small></div>
  <ul>{linked.map(l=><li key={l.url}><span>{l.title}<small>来自「{l.from}」{l.section?` · ${l.section.slice(0,30)}`:''}</small></span><button className="button secondary compact" disabled={disabled||!session?.connected} onClick={()=>void read([l.url])}>读取</button></li>)}</ul>
  {linked.length>1&&<button className="text-button" disabled={disabled||!session?.connected} onClick={()=>void read(linked.map(l=>l.url))}>全部读取</button>}
 </div>}
 </div>
}
