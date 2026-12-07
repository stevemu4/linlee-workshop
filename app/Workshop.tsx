import {useRoute} from './campaign/route';
import {useCampaign} from './campaign/store';
import MerchPanel from './MerchPanel';
import React, {lazy, Suspense, useCallback, useLayoutEffect, type RefObject, useEffect, useRef, useState} from 'react';
import {Calculator, Presentation, Sun, Moon, PenLine, Cloud, FolderKanban, Package} from 'lucide-react';
import {validToolProject} from './campaign/core/bridge.js';
const MyAccount = lazy(()=>import('./MyAccount'));
import {useIndicator} from './motion';
import {useProjectSpace} from './ProjectSpace';
import ErrorBoundary from './ErrorBoundary';
import type {ToolId, ToolProject} from './campaign/types';
import {accountToolStorage} from '../lib/tool-storage.mjs';
import type {CloudEditor} from './CloudProjects';
const Briefing=lazy(()=>import('./page'));
import {AccountMenu, type Account} from './Account';

const WorkshopAdmin = lazy(() => import('./WorkshopAdmin'));
const CampaignWorkspace = lazy(() => import('./campaign/CampaignWorkspace'));
// 「项目」放第一个：项目是主线，测算、宣讲、文案都是给某个项目干活的工具。
const tools = [
  {id:'campaign', label:'项目', Icon:FolderKanban},
  {id:'calculator', label:'目标测算', Icon:Calculator},
  {id:'briefing', label:'宣讲 / PPT', Icon:Presentation},
  {id:'copydesk', label:'文案台', Icon:PenLine},
  {id:'merch', label:'周边大货', Icon:Package},
] as const;
type Tool = (typeof tools)[number]['id'] | 'admin' | 'account';
export type CalculatorLink = {id:string; name:string; launch:string; requestId:string};

function toolForHash(hash:string, isAdmin:boolean):Tool {
  const name = hash.slice(1).split(/[/?]/)[0];
  if (name === 'account') return 'account';
  if (name === 'admin' && isAdmin) return 'admin';
  return tools.find(tool => tool.id === name)?.id ?? 'campaign';
}
function merchRouteProject(hash:string) {
  const match = /^#merch\/p\/([^/?]+)$/.exec(hash);
  if (!match) return undefined;
  try {return decodeURIComponent(match[1]);} catch {return undefined;}
}
function preferredTheme() {
  try {return localStorage.getItem('linleework-theme') || (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');}
  catch {return 'light';}
}

type FrameWindow=Window & {workshopFlush?:()=>void};
export default function Workshop({user,editor,hint,initialTool,campaignRoute,onTeamTool,onLeave,onCloud,cloudStatus,prepareRef}:{user:Account;editor:CloudEditor|null;hint?:ToolProject;initialTool?:string;campaignRoute:string;onTeamTool:(tool:ToolId, project:ToolProject)=>void;onLeave:(target?:ToolId)=>void;onCloud:()=>void;cloudStatus:string;prepareRef:RefObject<(()=>Promise<void>)|null>}){

  const {space,member,positionTitle,membershipKnown}=useProjectSpace();
  const isAdmin = Boolean(user.isAdmin);
  const [tool,setTool] = useState<Tool>(() => editor ? toolForHash('#'+(initialTool||'calculator'),isAdmin) : toolForHash(location.hash || (new URLSearchParams(location.search).has('feishu')?'#briefing':''),isAdmin));
  const [visited,setVisited] = useState<Set<Tool>>(() => new Set([tool]));
  const [linked,setLinked] = useState<CalculatorLink|null>(null);
  const [theme,setTheme] = useState(preferredTheme);
  const frame = useRef<HTMLIFrameElement>(null);
  const copyFrame = useRef<HTMLIFrameElement>(null);
 const prepareBriefing=useRef<(()=>Promise<void>)|null>(null);
 useLayoutEffect(()=>{
  const host=window as Window & {workshopScratchFor?:(child:Window)=>ReturnType<typeof accountToolStorage>; workshopProjectFor?:(child:Window)=>CloudEditor['bridge']};
  host.workshopScratchFor=child=>{
   if(editor || (child!==frame.current?.contentWindow && child!==copyFrame.current?.contentWindow))throw Error('无法打开工具草稿。');
   return accountToolStorage(user.id);
  };
  host.workshopProjectFor=child=>{
   if(!editor || (child!==frame.current?.contentWindow && child!==copyFrame.current?.contentWindow))throw Error('云端项目尚未打开。');
   const b=editor.bridge;
   // 附上看板里的级别、类型、上线日：工具新建时直接带上，不用再填一遍
   return {get id(){return b.id},get name(){return b.name},storage:b.storage,space,hint:hint?.id===b.id?hint:undefined} as CloudEditor['bridge'];
  };
  prepareRef.current=async()=>{
   for(const ref of [frame,copyFrame]) (ref.current?.contentWindow as FrameWindow|null)?.workshopFlush?.();
   await prepareBriefing.current?.();
   await editor?.checkpoint();
  };
  return ()=>{delete host.workshopProjectFor;delete host.workshopScratchFor;prepareRef.current=null};
 },[editor,prepareRef,hint,space,user.id]);
 const embed='?workshop=1'+(editor?'&cloud=1':'&scratch=1');
  const route = useRoute();
  const [merchId,setMerchId] = useState(()=>merchRouteProject(location.hash));
  const lastCampaign = useRef(merchId ? '#campaign/p/'+encodeURIComponent(merchId) : campaignRoute);
  const [campaignRefresh,setCampaignRefresh] = useState(0);

  const activate = useCallback((next:Tool) => {
    setTool(next);
    setVisited(previous => previous.has(next) ? previous : new Set([...previous,next]));
    if (next === 'copydesk') copyFrame.current?.contentWindow?.postMessage({type:'linleework-copy-refresh'},location.origin);
    if (next === 'campaign') setCampaignRefresh(n => n + 1);
  },[]);
  const select = useCallback((next:Tool) => {
    if(editor && next==='campaign'){onLeave();return;}
    if(next==='merch' && tool==='merch')return;
    if(next==='merch' && !editor && tool==='campaign' && route.view==='project'){
      location.hash='#merch/p/'+encodeURIComponent(route.id);
      return;
    }
    const dest = next === 'campaign' ? lastCampaign.current : '#' + next + (editor && next!=='admin'?'/p/'+encodeURIComponent(editor.state().remoteId):'');
    if (location.hash === dest) activate(next);
    else location.hash = dest;
  },[activate,editor,onLeave,tool,route]);

  useEffect(() => {
    const sync = () => {
      setMerchId(merchRouteProject(location.hash));
      const next = toolForHash(location.hash,isAdmin);
      if (next === 'campaign' && editor){onLeave();return;}
      if (next === 'campaign') lastCampaign.current = location.hash;
      activate(next);
    };
    if (new URLSearchParams(location.search).has('feishu')) {
      try {sessionStorage.removeItem('linleework-return-tool');} catch { /* optional marker */ }
    }
    if (toolForHash(location.hash,isAdmin) === 'campaign') lastCampaign.current = location.hash;
    window.addEventListener('hashchange',sync);
    return () => window.removeEventListener('hashchange',sync);
  },[activate,isAdmin,editor,onLeave,onTeamTool]);

  const sendTheme = useCallback(() => {
    for (const ref of [frame,copyFrame]) ref.current?.contentWindow?.postMessage({type:'linleework-theme',theme},location.origin);
  },[theme]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {localStorage.setItem('linleework-theme',theme);} catch { /* optional preference */ }
    sendTheme();
  },[theme,sendTheme]);
  useEffect(() => {
    const receive = (event:MessageEvent) => {
      if (event.origin !== location.origin) return;
      if (event.source === copyFrame.current?.contentWindow && event.data?.type === 'linleework-copy-ready') {sendTheme();return;}
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      if (event.data?.type === 'linleework-ready') {sendTheme();return;}
      if (event.data?.type !== 'linleework-briefing') return;
      const p = event.data.project;
      if (!p || typeof p.id !== 'string' || p.id.length > 200 || typeof p.name !== 'string' || p.name.length > 200 || typeof p.launch !== 'string' || p.launch.length > 20) return;
      setLinked({id:p.id,name:p.name,launch:p.launch,requestId:crypto.randomUUID()});
      select('briefing');
    };
    window.addEventListener('message',receive);
    return () => window.removeEventListener('message',receive);
  },[select,sendTheme]);

  // 项目管理 → 其他工具：同一个项目 ID 打开。宣讲台走原来测算台带项目的那条路。
  const openTool = useCallback((target:ToolId, project:ToolProject) => {
    if (!validToolProject(project)) return;
    onTeamTool(target,project);
  },[onTeamTool]);

  const membership=member?positionTitle:membershipKnown?'未绑定（由管理员设置）':'暂时无法读取成员绑定';
  // 工具之间左右排开：往右边的工具切，新内容从右边进来，反之从左边
  const order = (t:Tool) => (t==='admin'||t==='account') ? tools.length : tools.findIndex(x=>x.id===t);
  const lastTool = useRef(tool);
  const dirRef = useRef<'fwd'|'back'|''>('');
  if (lastTool.current !== tool) { dirRef.current = order(tool) > order(lastTool.current) ? 'fwd' : 'back'; lastTool.current = tool; }
  const panelDir = dirRef.current || undefined;
  // iframe 里的页面加载完才淡入，不让人看到白底闪一下
  const frameLoaded = useCallback((e:React.SyntheticEvent<HTMLIFrameElement>) => { e.currentTarget.dataset.loaded = 'true'; sendTheme(); },[sendTheme]);
  const cloudState = /待重试/.test(cloudStatus) ? 'error' : /同步中|待同步/.test(cloudStatus) ? 'busy' : /冲突|更新/.test(cloudStatus) ? 'warn' : '';
  const navRef = useRef<HTMLElement>(null);
  useIndicator(navRef, 'button.active', tool);

  const campaign = useCampaign();
  const projectId = merchId;
  const project = campaign.account?.id === user.id ? campaign.data?.projects.find(p => p.id === projectId) : undefined;
  const projectHint = hint?.id === projectId ? hint : undefined;
  return <div className="workshop" data-cloud-project={editor?'true':undefined}>
    <header className="workshop-top">
      <a className="workshop-brand" href="#campaign" aria-label="品牌营销工作坊首页"><span className="workshop-mark" aria-hidden="true"/><span><b>品牌营销工作坊</b><small>LINLEE WORKSHOP</small></span></a>
      <nav className="workshop-nav" aria-label="工作工具" ref={navRef}>
        <span className="m-ind" aria-hidden="true"/>
        {tools.map(({id,label,Icon}) => <button key={id} className={tool===id?'active':''} aria-pressed={tool===id} onClick={()=>editor && id!=='campaign' && id!=='merch' ? onLeave(id) : select(id)}><Icon size={16}/><span>{label}</span></button>)}
      </nav>
      <div className="workshop-tools">
        {(editor||tool==='campaign')&&<button className="cloud-trigger" data-state={cloudState} aria-label={(space==='device'?'本机项目，':'云端项目，')+cloudStatus} title={editor?`${editor.state().name} · ${cloudStatus}`:space==='device'?'打开本机的项目和工具资料':'打开营销部的项目和工具资料'} onClick={onCloud}><Cloud size={16}/><span key={cloudStatus} className="cloud-label">{cloudStatus}</span></button>}
        <AccountMenu user={user} membership={membership}/>
        <button className="workshop-theme" aria-label={theme==='dark'?'切换浅色':'切换深色'} title={theme==='dark'?'切换浅色':'切换深色'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}><span className="theme-icon" key={theme}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</span></button>
      </div>
    </header>
    {tool==='merch' && <main className="workshop-panel workshop-merch" data-dir={panelDir}>
      <MerchPanel accountId={String(user.id)} projectId={projectId} projectName={project?.name ?? editor?.state().name ?? projectHint?.name} launchDate={project?.launchDate ?? projectHint?.launch} grade={project?.grade ?? projectHint?.level} space={space} theme={theme} />
    </main>}
    <div className="workshop-panel" data-dir={panelDir} hidden={tool!=='campaign'}>{visited.has('campaign')&&<ErrorBoundary name="项目"><Suspense fallback={<div className="loading m-late">正在打开项目…</div>}><CampaignWorkspace user={user} active={tool==='campaign'} openTool={openTool} refresh={campaignRefresh}/></Suspense></ErrorBoundary>}</div>
    <div className="workshop-panel workshop-calculator" data-dir={panelDir} hidden={tool!=='calculator'}>{(editor||visited.has('calculator'))&&<iframe ref={frame} title="目标测算台" src={'/calculator/index.html'+embed} onLoad={frameLoaded}/>}</div>
    <div className="workshop-panel workshop-copydesk" data-dir={panelDir} hidden={tool!=='copydesk'}>{visited.has('copydesk')&&<iframe ref={copyFrame} title="文案台" src={'/copydesk/index.html'+embed} onLoad={frameLoaded}/>}</div>
    <div className="workshop-panel workshop-briefing" data-dir={panelDir} hidden={tool!=='briefing'}>{visited.has('briefing')&&<ErrorBoundary name="宣讲台"><Suspense fallback={<div className="loading m-late">正在打开宣讲台…</div>}><Briefing accountId={user.id} linkedProject={linked} editor={editor} prepareRef={prepareBriefing}/></Suspense></ErrorBoundary>}</div>
    {tool==='account'&&<div className="workshop-panel"><ErrorBoundary name="我的账号"><Suspense fallback={<div className="loading">正在打开账号…</div>}><MyAccount user={user} membership={membership}/></Suspense></ErrorBoundary></div>}
    {tool==='admin'&&isAdmin&&<div className="workshop-panel" data-dir={panelDir}><ErrorBoundary name="管理台"><Suspense fallback={<div className="loading m-late">正在打开管理台…</div>}><WorkshopAdmin user={user}/></Suspense></ErrorBoundary></div>}
  </div>;
}
