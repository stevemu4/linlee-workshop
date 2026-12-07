import {useEffect,useMemo,useRef,useState} from 'react';
import {ProjectSpace,confirmProjectShare,useProjectSpace,type Space} from './ProjectSpace';
import {deviceClient,readDeviceBoard,blankTools,shareDeviceProject} from '../lib/device-projects.mjs';
import {DUR,reducedMotion,useFlip,useLate} from './motion';
import {Cloud,FolderOpen,RefreshCw,Trash2,X} from 'lucide-react';
import Workshop from './Workshop';
import {toolProject,validToolProject} from './campaign/core/bridge.js';
import type {Project,ToolProject} from './campaign/types';
import type {Account} from './Account';
import {createProjectEditor} from '../lib/cloud-editor.mjs';
import {createCloudClient} from '../lib/cloud-client.mjs';
import {teamRequest} from '../lib/team-client.mjs';
import {legacyChoices,migrateSelected} from '../lib/team-migrate.mjs';
import {draftStore} from '../lib/cloud-local.mjs';
import {projectTools,toolNames} from '../lib/cloud-format.mjs';
import './cloud-projects.css';

export type CloudEditor=ReturnType<typeof createProjectEditor>;
type Status=ReturnType<CloudEditor['state']>;
type Row={id:string;name:string;tools:string[];revision?:string;updated?:number;key?:string;boardOnly?:boolean;hint?:ToolProject};
type Catalog={cloud:Row[];local:Row[];drafts:Row[]};
type Input={remoteId:string;revision:string|null;project:{id:string;calculator?:unknown;briefing?:unknown;copydesk?:unknown};pending?:boolean;key?:string;suffix?:string};
const empty:Catalog={cloud:[],local:[],drafts:[]};
const labels:Record<string,string>=toolNames;
const date=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const describe=(error:unknown)=>error instanceof TypeError?'连接失败，请检查网络后重试。':error instanceof Error?error.message:'项目暂时无法打开。';

export default function CloudProjects({user,member,positionTitle,membershipKnown,canReadTeam}:{user:Account;positionTitle:string;membershipKnown:boolean;member:string|null;canReadTeam:boolean}){
 const preference='workshop-space:'+user.id;
 const [preferredSpace,setSpace]=useState<Space>(()=>{try{return sessionStorage.getItem(preference)==='device'?'device':'team'}catch{return 'team'}});
 const space=canReadTeam?preferredSpace:'device';
 function switchTo(next:Space,id?:string,library=false){
   if(next==='team'&&!canReadTeam)return;
   const hash=library?'#cloud-projects':id?'#campaign/p/'+encodeURIComponent(id):'#campaign';
   try{sessionStorage.setItem(preference,next);}catch{}
   if(next===space){location.hash=hash;return;}
   try{sessionStorage.removeItem((next==='team'?'linleework-team-active:':'linleework-device-active:')+user.id);}catch{}
   history.replaceState(null,'',location.pathname+location.search+hash);
   setSpace(next);
 }
 return <ProjectSpace.Provider value={{space,member,positionTitle,membershipKnown,switchTo,canReadTeam}}><ProjectLibrary key={space} user={user}/></ProjectSpace.Provider>;
}

function ProjectLibrary({user}:{user:Account}){
 const {space,switchTo,canReadTeam,member}=useProjectSpace(),device=space==='device';
 const client=useMemo(()=>device?deviceClient(user.id):createCloudClient(user.id,fetch,true),[device,user.id]);
 const active=useRef<CloudEditor|null>(null),prepare=useRef<(()=>Promise<void>)|null>(null);
 const [editor,setEditor]=useState<CloudEditor|null>(null),[status,setStatus]=useState<Status|null>(null);
 const [initialTool,setInitialTool]=useState<string>(),[open,setOpen]=useState(()=>location.hash==='#cloud-projects');
 const [catalog,setCatalog]=useState<Catalog>(empty),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[listError,setListError]=useState(''),[removing,setRemoving]=useState<Row|null>(null),[closing,setClosing]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),version=useRef(0),locked=useRef(false),alive=useRef(true);
 const owner=(device?'device-drafts:':'marketing:')+user.id;
 const pointer=(device?'linleework-device-active:':'linleework-team-active:')+user.id;
 const [wanted,setWanted]=useState<string>('');
 const returnRoute=useRef('#campaign');
 const [query,setQuery]=useState('');
 const [notice,setNotice]=useState('');
 const [hint,setHint]=useState<ToolProject>();
 const activeHint=useRef<ToolProject|undefined>(undefined);
 function selectHint(value?:ToolProject){activeHint.current=value;setHint(value);}
 const [restoring,setRestoring]=useState(()=>{try{return !!sessionStorage.getItem(pointer)}catch{return false}});
 function remember(s:Status|null){try{if(s)sessionStorage.setItem(pointer,JSON.stringify({key:s.key,id:s.remoteId,projectRoute:true,returnRoute:returnRoute.current,hint:activeHint.current?.id===s.remoteId?activeHint.current:undefined}));else sessionStorage.removeItem(pointer)}catch{}}
 async function activate(value:Input,preferred=location.hash.slice(1).split('/')[0]){
   const next=createProjectEditor(value,{owner,client,drafts:draftStore,onState:(s:Status)=>{
     if(active.current===next && alive.current){setStatus(s);remember(s);}
   }});
   try{await next.start()}catch(e){next.stop();throw e}
   if(!alive.current){next.stop();return;}
   active.current?.stop();
   active.current=next;
   const available=projectTools(value.project),tool=['calculator','briefing','copydesk','merch'].includes(preferred)?preferred:available[0];
   if(/^#campaign(?:[/?]|$)/.test(location.hash))returnRoute.current=location.hash;
   setInitialTool(tool);history.replaceState(null,'',location.pathname+location.search+'#'+tool+'/p/'+encodeURIComponent(value.remoteId));
   const s=next.state();remember(s);setStatus(s);setEditor(next);hide();setError('');
 }
 async function refresh(){
   const run=++version.current;setLoading(true);setListError('');
   const results=await Promise.allSettled([client.list(),device?Promise.resolve().then(()=>readDeviceBoard(user.id)):teamRequest(user.id),draftStore.list(owner)]);
   if(run!==version.current || !alive.current)return;
   setCatalog(previous=>({
     cloud:results[0].status==='fulfilled'?results[0].value:previous.cloud,
     local:results[1].status==='fulfilled'?results[1].value.data.projects.map((p:Project)=>({id:p.id,name:p.name,tools:[],boardOnly:true,hint:toolProject(p)})):previous.local,
     drafts:results[2].status==='fulfilled'?results[2].value:previous.drafts
   }));
   const failures=results.flatMap((r,i)=>r.status==='rejected'?[['工具资料','项目看板','待同步草稿'][i]+'读取失败。'+describe(r.reason)]:[]);
   setListError(failures.join(' '));setLoading(false);
 }
 useEffect(()=>{
   alive.current=true;
   let cancelled=false;
   async function resume(){
     try{
       const saved=JSON.parse(sessionStorage.getItem(pointer)||'null');
       if(!saved)return;
       const route=location.hash;
       const callback=new URLSearchParams(location.search).has('feishu');
       const toolRoute=/^#(calculator|briefing|copydesk|merch)(?:$|\/p\/)/.test(route);
       if(!callback && (!toolRoute || (saved.projectRoute && !route.endsWith('/p/'+encodeURIComponent(saved.id))))){remember(null);return;}
       if(typeof saved.returnRoute==='string' && /^#campaign(?:[/?]|$)/.test(saved.returnRoute))returnRoute.current=saved.returnRoute;
       if(saved.hint?.id===saved.id && validToolProject(saved.hint))selectHint(saved.hint);
       const draft=await draftStore.get(owner,saved.key);
       const value=draft||await client.load(saved.id);
       if(!cancelled)await activate(value);
     }catch(e){if(!cancelled){setError(describe(e));setOpen(true);}}
     finally{if(!cancelled)setRestoring(false);}
   }
   void resume();
   const check=()=>{if(document.visibilityState==='visible')void active.current?.check();};
   const unload=(event:BeforeUnloadEvent)=>{if(active.current?.needsLocalSave()){event.preventDefault();event.returnValue='';}};
   window.addEventListener('online',check);window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);
   window.addEventListener('beforeunload',unload);
   const timer=window.setInterval(check,60000);
   return ()=>{cancelled=true;alive.current=false;active.current?.stop();clearInterval(timer);window.removeEventListener('online',check);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);window.removeEventListener('beforeunload',unload);};
 },[client,pointer]);
 useEffect(()=>{
   const node=dialog.current;
   if(!node||!open)return;
   node.showModal();void refresh();
   return ()=>{version.current++;node.close();};
 },[open]);
 function show(tool=''){clearTimeout(closeTimer.current);setWanted(tool);setQuery('');setError('');setRemoving(null);setClosing(false);setOpen(true);}
 // 关弹窗先播退场，再真正关掉
 const closeTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 function hide(){setClosing(true);clearTimeout(closeTimer.current);closeTimer.current=setTimeout(()=>{setOpen(false);setClosing(false)},reducedMotion()?0:DUR.fast);}
 async function act(fn:()=>Promise<void>){
   if(locked.current)return;
   locked.current=true;setBusy(true);setError('');
   try{await fn();}catch(e){setError(describe(e));}finally{locked.current=false;if(alive.current)setBusy(false);}
 }
 async function flush(){await prepare.current?.();await active.current?.settle();}
 async function openCloud(row:Row){
   await flush();
   const current=active.current;
   if(current?.state().remoteId===row.id && current.state().dirty){
     await current.sync();
     if(current.state().dirty)throw Error(current.state().message||'当前改动还在同步，请稍后重试。');
   }
   await activate(await client.load(row.id),wanted);
 }
 async function openProject(row:Row,tool:string){
   await flush();
   try{await activate(await client.load(row.id),tool);return;}
   catch(e){if((e as {status?:number}).status!==404)throw e;}
   const project=blankTools(row.id,row.name);
   try{await client.save({remoteId:row.id,revision:null,project,name:row.name});}
   catch(e){if((e as {status?:number}).status!==409)throw e;}
   await activate(await client.load(row.id),tool);
 }
 const [legacy,setLegacy]=useState<Awaited<ReturnType<typeof legacyChoices>>>([]);
 const [legacyIndex,setLegacyIndex]=useState('');
 const [legacyRead,setLegacyRead]=useState(false);
 async function migrate(){
   const selected=legacy[Number(legacyIndex)];
   if(legacyIndex===''||!selected)return;
   await flush();await migrateSelected(user.id,selected);
   await refresh();window.dispatchEvent(new Event('focus'));
   setNotice('已共享「'+selected.name+'」，原稿已保留。');setLegacyIndex('');
 }
 async function recover(row:Row){
   if(row.key===active.current?.key){hide();void active.current?.sync();return;}
   await flush();
   const saved=await draftStore.get(owner,row.key);
   if(!saved){await refresh();throw Error('这份草稿已同步，请打开云端项目。');}
   await activate(saved);void active.current?.sync();
 }
 async function leave(tool?:string){
   await flush();active.current?.stop();active.current=null;
   const destination=/^#campaign(?:[/?]|$)/.test(location.hash)?location.hash:returnRoute.current;
   remember(null);history.replaceState(null,'',location.pathname+location.search+(tool?'#'+tool:destination));setInitialTool('campaign');setEditor(null);setStatus(null);hide();
 }
 async function remove(row:Row){
   await flush();
   if(active.current?.state().remoteId===row.id && active.current.state().dirty)throw Error('请先同步当前草稿。');
   if(!row.revision)throw Error('请刷新云端项目列表。');
   if(!('remove' in client))throw Error('请打开团队共享项目。');
   await client.remove({id:row.id,revision:row.revision});
   setRemoving(null);
   if(active.current?.state().remoteId===row.id)await leave();
   else await refresh();
 }
 const busyLate=useLate(busy,250);
 // 当前项目排第一；有工具资料、最近改过的靠前；只在看板上的项目按看板顺序排在后面
 const projectRows=useMemo(()=>{
   const all=new Map(catalog.local.map(row=>[row.id,row]));
   for(const row of catalog.cloud)all.set(row.id,{...row,hint:all.get(row.id)?.hint});
   return [...all.values()].map((row,i)=>({row,i})).sort((a,b)=>Number(b.row.id===status?.remoteId)-Number(a.row.id===status?.remoteId)||(b.row.updated||0)-(a.row.updated||0)||a.i-b.i).map(x=>x.row);
 },[catalog,status?.remoteId]);
 const listRef=useRef<HTMLDivElement>(null);
 const search=query.trim().toLocaleLowerCase();
 const matches=(row:Row)=>row.name.toLocaleLowerCase().includes(search);
 const visibleProjects=projectRows.filter(matches);
 const visibleDrafts=catalog.drafts.filter(r=>r.key!==editor?.key && matches(r));
 useFlip(listRef,visibleProjects.map(r=>r.id).join(',')+'|'+visibleDrafts.map(r=>r.key).join(','));
 function openRow(row:Row){
   selectHint(row.hint);
   return row.boardOnly?openProject(row,wanted||'calculator'):openCloud(row);
 }
 const sharedLabel=!status?'云端项目':status.status==='error'?'同步待重试':status.status==='syncing'?'同步中':status.dirty?'待同步':status.newer?'云端有更新':status.forked?'已存冲突副本':'已同步';
 const cloudLabel=device?(!status?'本机项目':status.status==='error'?'本机保存失败':status.dirty?'正在保存到本机':'已存本机'):sharedLabel;
 function rows(items:Row[],mode:'cloud'|'drafts'){
   return <ul className="cloud-list">{items.map(row=><li key={row.key||row.id} data-flip={(row.key||row.id)+mode} className={mode==='cloud'&&status?.remoteId===row.id?'is-current':undefined}>
     <div><strong>{row.name}</strong><small>{row.tools.map(t=>labels[t]).join(' · ')}{row.updated?'　'+date.format(row.updated):''}</small></div>
     {mode==='cloud'&&device&&row.hint&&member&&<button className="cloud-action" disabled={busy} aria-label={'上传共享 '+row.name} onClick={()=>void act(async()=>{
       if(!await confirmProjectShare(row.name))return;
       await flush();await shareDeviceProject(user.id,row.id);remember(null);switchTo('team',row.id);
     })}>上传共享</button>}
     {mode==='cloud'&&!device&&user.isAdmin&&!row.boardOnly&&<button className="cloud-icon" aria-label={'删除云端项目 '+row.name} disabled={busy} onClick={()=>setRemoving(row)}><Trash2 size={15}/></button>}
     <button className="cloud-action" disabled={busy} onClick={()=>void act(()=>mode==='drafts'?recover(row):openRow(row))}>{<FolderOpen size={15}/>}
       {mode==='drafts'?'继续编辑':status?.remoteId===row.id&&status.newer?'打开最新版':'打开'}</button>
   </li>)}</ul>;
 }
 return <>
   {restoring?<div className="account-gate" role="status"><div className="m-late">正在打开云端项目…</div></div>:<Workshop key={editor?.key||'local'} user={user} editor={editor} hint={hint} initialTool={initialTool} campaignRoute={returnRoute.current} cloudStatus={cloudLabel} onLeave={target=>void act(async()=>{try{await leave(target);}catch(e){show();throw e;}})} onTeamTool={(tool,project)=>{void act(async()=>{try{selectHint(project);await openProject({id:project.id,name:project.name,tools:[]},tool);}catch(e){show(tool);throw e;}});}} onCloud={()=>show()} prepareRef={prepare}/>}
   {busyLate&&!open&&<div className="route-progress" role="progressbar" aria-label="正在打开项目"/>}
   {open&&<dialog ref={dialog} className="cloud-dialog" data-closing={closing||undefined} aria-labelledby="cloud-title" onCancel={e=>{e.preventDefault();if(!busy)hide();}}>
     <div className="cloud-head"><div><h2 id="cloud-title"><Cloud size={22}/>{device?'本机项目':'云端项目'}</h2><p>{device?'当前浏览器':'营销部共享'} · {user.name}</p></div><button aria-label={device?'关闭本机项目':'关闭云端项目'} title="关闭" className="cloud-icon" disabled={busy} onClick={hide}><X size={19}/></button></div>
     <label className="library-space">项目位置 <select aria-label="当前项目库" value={space} disabled={busy} onChange={e=>{
        const next=e.target.value as Space;
        void act(async()=>{await flush();remember(null);switchTo(next,undefined,true);});
     }}><option value="device">本机项目</option><option value="team" disabled={!canReadTeam}>{canReadTeam?'营销部共享':'营销部共享（需授权）'}</option></select></label>
     {status&&<div className="cloud-current"><div><strong>{status.name}</strong><small role="status">{cloudLabel}{status.message?' · '+status.message:''}</small></div>{status.dirty&&<button disabled={busy} onClick={()=>void act(async()=>{await prepare.current?.();await editor?.sync();await refresh();})}>{device?'重试保存':'立即同步'}</button>}<button disabled={busy} onClick={()=>void act(leave)}>返回项目看板</button></div>}
     <div className="cloud-toolbar"><strong>{wanted?'在'+labels[wanted]+'里打开哪个项目？':device?'本机的项目与工具资料':'营销部的项目与工具资料'}</strong><button aria-label="刷新项目列表" className="cloud-icon" disabled={busy||loading} onClick={()=>void refresh()}><RefreshCw size={16}/></button></div>
     {!removing&&(projectRows.length>0||catalog.drafts.length>0||!!query)&&<input type="search" className="cloud-search" placeholder="按项目名称搜索" aria-label="按项目名称搜索" value={query} onChange={e=>setQuery(e.target.value)}/>}
     {!device&&<details onToggle={e=>{if(e.currentTarget.open)void act(async()=>{setLegacyIndex('');setLegacy(await legacyChoices(user.id,Boolean(user.isAdmin)));setLegacyRead(true);});}}><summary>迁入旧版项目</summary>
       {legacy.length>0?<><label>选择要共享的旧资料 <select value={legacyIndex} onChange={e=>setLegacyIndex(e.target.value)}><option value="">请选择</option>{legacy.map((item,i)=><option key={item.kind+item.id} value={i}>{item.name} · {item.label}</option>)}</select></label>
       <p>仅上传所选资料，获授权的营销部成员可见，原稿保留。</p><button disabled={busy||legacyIndex===''} onClick={()=>void act(migrate)}>上传所选资料</button></>:<p>{legacyRead?'没有找到可迁入的旧资料。':'正在查找旧资料…'}</p>}
     </details>}
     {notice&&<p role="status">{notice}</p>}
     {error&&<p role="alert" className="cloud-error">{error}</p>}
     {listError&&<p role="status" className="cloud-error">{listError}</p>}
     {removing?<div className="cloud-confirm"><strong>删除云端的「{removing.name}」？</strong><p>所有已授权成员将无法再打开这份团队工具稿。项目管理看板仍保留。</p><button disabled={busy} onClick={()=>setRemoving(null)}>取消</button><button className="cloud-danger" disabled={busy} onClick={()=>void act(()=>remove(removing))}>确认删除</button></div>:<div className="cloud-body" aria-busy={loading||busy} ref={listRef}>
       {visibleDrafts.length>0&&<><h3>{device?'待保存草稿':'待同步草稿'}</h3>{rows(visibleDrafts,'drafts')}</>}
       {rows(visibleProjects,'cloud')}
       {search&&!visibleProjects.length&&!visibleDrafts.length&&!loading&&!listError&&<p role="status">没有找到匹配的项目。<button onClick={()=>setQuery('')}>清除搜索</button></p>}
       {!search&&!listError&&!visibleDrafts.length&&!catalog.cloud.length&&!catalog.local.length&&<p>{loading?'正在读取项目…':(device?'本机还没有项目。':'营销部还没有项目。')+'在「项目」里点「新项目」建一个，三个工具就都能打开它。'}</p>}
     </div>}
   </dialog>}
 </>;
}
