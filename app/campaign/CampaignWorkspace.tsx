// 项目管理：工作坊里的「项目」。一个外壳、一个账号、一套样式，和测算、宣讲、文案用同一个项目 ID。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search, Bell, ArrowLeft } from 'lucide-react';
import './campaign.css';
import { attentionItems } from './core/attention.js';
import { start, useCampaign, loadSeed, type Account } from './store';
import { SEED_PROJECTS, SEED_TODO } from './core/seed.js';
import { confirmAsk } from '../motion';
import { useRoute, TABS, href, go, type Tab } from './route';
import { useToolStatus } from './toolStatus';
import { useOutside } from './ui';
import {confirmProjectShare,useProjectSpace} from '../ProjectSpace';
import {shareDeviceProject} from '../../lib/device-projects.mjs';
import {toast} from '../motion';
import { Num, Presence, useIndicator } from '../motion';
import Overview from './views/Overview';
import ProjectView from './views/Project';
import { Todo, Collab, Assets, Budget, Report, Archive } from './views/Pages';
import Inspector from './Inspector';
import Palette from './Palette';
import { NewProject, FillCollab, EditProject, EditBudget } from './Dialogs';
import { daysBetween, isActiveProject } from './core/metrics.js';
import type { Attention, OpenTool } from './types';

type Dialog = null | { kind: 'new'; from?: string } | { kind: 'fill'; id: string } | { kind: 'edit'; id: string } | { kind: 'budget'; id: string };

export default function CampaignWorkspace({ user, active, openTool, refresh }: { user: Account; active: boolean; openTool: OpenTool; refresh: number }) {
  const {space,member,switchTo,canReadTeam}=useProjectSpace();
  const [sharing,setSharing]=useState(false);
  useEffect(() => start(user,space,member), [user.id,space,member]);
  const { data, error, me } = useCampaign();
  const route = useRoute();
  const tools = useToolStatus(user.id,refresh,space);
  const [node, setNode] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const lastDialog = useRef<Dialog>(null);
  if (dialog) lastDialog.current = dialog;
  const [palette, setPalette] = useState(false);
  const [bell, setBell] = useState(false);
  const bellRef = useOutside<HTMLDivElement>(bell, useCallback(() => setBell(false), []));
  const tabsRef = useRef<HTMLElement>(null);

  const pid = route.view === 'project' ? route.id : null;
  useEffect(() => { if (!pid) setNode(null); }, [pid]);
  useEffect(() => { setBell(false); }, [route]);

  const openProject = useCallback((id: string, nodeId?: string) => { setNode(nodeId || null); go(href.project(id)); }, []);
  const onAttention = useCallback((a: Attention) => {
    if (a.target.project) openProject(a.target.project, a.target.node);
    else if (a.target.tab) go(href.tab(a.target.tab as Tab));
  }, [openProject]);

  // 页面方向：进项目是"往里走"，回全览是"往回走"，同级 tab 按左右顺序。动效据此决定从哪边进来。
  const viewKey = route.view === 'project' ? `p:${route.id}` : route.view;
  const depth = route.view === 'project' ? 1 : 0;
  const index = TABS.findIndex(([k]) => k === route.view);
  const nav = useRef({ key: '', depth: 0, index: 0, dir: 'in' });
  if (nav.current.key !== viewKey) {
    const p = nav.current;
    const dir = !p.key ? 'in' : depth !== p.depth ? (depth > p.depth ? 'fwd' : 'back') : index !== p.index ? (index > p.index ? 'fwd' : 'back') : 'in';
    nav.current = { key: viewKey, depth, index, dir };
  }

  // 滚动位置：进项目从顶部看起；回到列表页，回到离开时的位置。
  const scrolls = useRef(new Map<string, number>());
  const keyRef = useRef(viewKey);
  useEffect(() => {
    try { history.scrollRestoration = 'manual'; } catch { /* 老浏览器 */ }
    let frame = 0;
    const save = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (active) scrolls.current.set(keyRef.current, scrollY); }); };
    addEventListener('scroll', save, { passive: true });
    return () => { removeEventListener('scroll', save); cancelAnimationFrame(frame); };
  }, [active]);
  useLayoutEffect(() => {
    if (keyRef.current === viewKey) return;
    keyRef.current = viewKey;
    if (!active) return;
    const bar = document.querySelector<HTMLElement>('.cm-bar');
    const top = bar ? bar.getBoundingClientRect().top + scrollY : 0;
    const saved = route.view === 'project' ? undefined : scrolls.current.get(viewKey);
    // 二级栏是吸顶的：内容从二级栏下面开始看，不用把整个工作坊顶栏也滚出来
    window.scrollTo({ top: saved ?? Math.min(scrollY, top), behavior: 'instant' as ScrollBehavior });
  }, [viewKey, active, route.view]);

  useIndicator(tabsRef, 'a.on', `${route.view}|${!!pid}|${data ? 1 : 0}`);

  // 快捷键只在项目页可见、焦点不在其他工具里时生效
  const nodeRef = useRef(node);
  nodeRef.current = node;
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (!/^#campaign(?:\/|\?|$)/.test(location.hash) || dialog || document.querySelector('dialog[open]')) return;
      const typing = (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable=true]');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); return; }
      if (typing || e.isComposing || palette) return;
      if (e.key === 'Escape' && nodeRef.current) { setNode(null); return; }
      if (nodeRef.current && data && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const n = data.nodes.find((x) => x.id === nodeRef.current);
        if (!n) return;
        const list = data.nodes.filter((x) => x.projectId === n.projectId);
        const next = list[list.indexOf(n) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) { e.preventDefault(); setNode(next.id); }
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, dialog, palette, data]);

  const project = pid && data ? data.projects.find((p) => p.id === pid) : undefined;
  const calcList = useMemo(() => [...tools.calculator.values()], [tools.calculator]);

  if (error) return <div className="cm"><div className="cm-page"><div className="cm-card cm-empty cm-view">{error}</div></div></div>;
  if (!data) return <div className="cm"><div className="cm-empty m-late">正在打开项目…</div></div>;
  const today = data.meta.today;
  const bellItems = (attentionItems(data, today, project ? { projectId: project.id } : {}) as Attention[]).slice(0, 7);
  const hot = bellItems.some((i) => i.tone === 'bad');
  const freshCalc = calcList.filter((c) => !data.projects.some((p) => p.id === c.id));

  const tabCount: Partial<Record<Tab, number>> = {
    // 待办只在知道你是谁时显示：你手上逾期和 7 天内到期的件数
    todo: me ? data.nodes.filter((n) => n.status !== 'done' && !n.backlog && n.ownerId === me.id && daysBetween(today, n.dueDate) <= 7 && data.projects.some((p) => p.id === n.projectId && isActiveProject(p))).length : 0,
    collab: data.collabs.filter((c) => c.status !== '已完成').length,
  };

  let view: ReactNode;
  const base = { data, today, onOpenProject: openProject };
  if (route.view === 'project') {
    view = project
      ? <ProjectView key={project.id} data={data} today={today} me={me} project={project} selected={node} onSelect={setNode} openTool={openTool} tools={tools} onFill={(id) => setDialog({ kind: 'fill', id })} onEdit={() => setDialog({ kind: 'edit', id: project.id })} onBudget={() => setDialog({ kind: 'budget', id: project.id })} />
      : <div className="cm-page"><div className="cm-card cm-empty">没找到这个项目，可能已被删除或改了编号。<a className="cm-txt-btn" href={href.tab('overview')}>回全览</a></div></div>;
  } else if (route.view === 'todo') view = <Todo {...base} me={me} />;
  else if (route.view === 'collab') view = <Collab {...base} onFill={(id) => setDialog({ kind: 'fill', id })} />;
  else if (route.view === 'assets') view = <Assets {...base} project={route.params.project || ''} setProject={(id) => go(href.tab('assets', id ? { project: id } : undefined))} />;
  else if (route.view === 'budget') view = <Budget {...base} me={me} onEditBudget={(id) => setDialog({ kind: 'budget', id })} />;
  else if (route.view === 'report') view = <Report {...base} />;
  else if (route.view === 'archive') view = <Archive {...base} />;
  else {
    const seedIds = SEED_PROJECTS.map((s: { n: number }) => `device-2027a000-0000-4000-8000-${String(s.n).padStart(12, '0')}`);
    const canSeed = (space === 'device' || !!user.isAdmin) && seedIds.some((id: string) => !data.projects.some((p) => p.id === id));
    const onSeed = async () => {
      try {
        const count = seedIds.filter(id => !data.projects.some(p => p.id === id)).length;
        const place = space === 'device' ? '本机' : '营销部共享空间';
        if (!await confirmAsk({ title: `载入 ${count} 个预置项目到${place}？`, body: `将导入清单中的项目、预算及已有记录。以下字段待确认：\n\n${SEED_TODO.join('\n')}`, ok: '确认载入', cancel: '取消' })) return;
        const added = await loadSeed(space);
        toast(`已载入 ${added} 个项目`);
      } catch (e) { toast((e as Error).message, true); }
    };
    view = <Overview data={data} today={today} onOpenProject={openProject} onAttention={onAttention} onNew={() => setDialog({ kind: 'new' })} onSeed={canSeed ? onSeed : undefined} />;
  }

  const shown = dialog || lastDialog.current;
  return (
    <div className="cm">
      <div className="cm-bar">
        {project ? (
          <div className="cm-crumb cm-swap" key="crumb"><a href={href.tab('overview')} className="cm-back"><ArrowLeft size={14} />全览</a><span className="faint">/</span><b>{project.name}</b></div>
        ) : (
          <nav className="cm-tabs cm-swap" aria-label="项目管理" ref={tabsRef} key="tabs">
            <span className="m-ind" aria-hidden="true" />
            {TABS.map(([k, label]) => (
              <a key={k} href={href.tab(k)} className={route.view === k ? 'on' : ''} aria-current={route.view === k ? 'page' : undefined}>
                {label}{tabCount[k] ? <span><Num value={tabCount[k]!} /></span> : null}
              </a>
            ))}
          </nav>
        )}
        <div className="cm-bar-r">
          {freshCalc.length > 0 && !project && <button className="cm-chip warn" onClick={() => setDialog({ kind: 'new', from: freshCalc[0].id })}>测算台有 {freshCalc.length} 个项目可带入</button>}
          {project && space==='device' && me && member && <button className="cm-btn s" disabled={sharing} onClick={async()=>{
            if(!await confirmProjectShare(project.name))return;
            setSharing(true);
            try{await shareDeviceProject(user.id,project.id);switchTo('team',project.id);}
            catch(error){toast((error as Error).message,true);}
            finally{setSharing(false);}
          }}>{sharing?'正在上传…':'上传共享'}</button>}
          <select className="cm-space" aria-label="项目位置" value={space} disabled={sharing} onChange={e=>switchTo(e.target.value==='device'?'device':'team')}><option value="device">本机</option><option value="team" disabled={!canReadTeam}>{canReadTeam?'营销部共享':'营销部共享（未授权）'}</option></select>
          <button className="cm-search" onClick={() => setPalette(true)} title="搜项目、跳页面（⌘K）"><Search size={14} /><span>搜项目、跳转</span><kbd>⌘K</kbd></button>
          <div className="cm-pop-wrap" ref={bellRef}>
            <button className="cm-icon" onClick={() => setBell(!bell)} title={project ? '本项目需要关注的事' : '需要关注的事'} aria-label={project ? '本项目需要关注的事' : '需要关注的事'} aria-expanded={bell}><Bell size={16} />{hot && <i className="cm-badge" />}</button>
            <Presence show={bell}>
              <div className="cm-pop">
                <div className="cm-pop-t">{project ? `本项目需要关注` : '需要关注'}</div>
                {bellItems.length ? bellItems.map((i, n) => <button key={n} className="cm-pop-i" onClick={() => { setBell(false); onAttention(i); }}><span className={`cm-mark ${i.tone}`}>{i.mark}</span><span><b>{i.title}</b><small>{i.sub}</small></span></button>) : <div className="cm-pop-i muted">都处理好了</div>}
              </div>
            </Presence>
          </div>
          {!member && <a className="cm-me unset" href="#account">绑定岗位</a>}
        </div>
      </div>

      <div className="cm-view" key={viewKey} data-dir={nav.current.dir}>{view}</div>

      <Inspector data={data} today={today} me={me} nodeId={project ? node : null} onSelect={setNode} onClose={() => setNode(null)} openTool={openTool} />
      <Presence show={palette}><Palette data={data} onClose={() => setPalette(false)} onNew={() => setDialog({ kind: 'new' })} /></Presence>
      <Presence show={dialog?.kind === 'new'}>{shown?.kind === 'new' && <NewProject data={data} calcProjects={calcList} initialFrom={shown.from} onClose={() => setDialog(null)} onCreated={(id,destination) => { setDialog(null); switchTo(destination,id); }} />}</Presence>
      <Presence show={dialog?.kind === 'edit'}>{shown?.kind === 'edit' && <EditProject data={data} me={me} projectId={shown.id} onClose={() => setDialog(null)} />}</Presence>
      <Presence show={dialog?.kind === 'budget'}>{shown?.kind === 'budget' && <EditBudget data={data} me={me} projectId={shown.id} onClose={() => setDialog(null)} />}</Presence>
      <Presence show={dialog?.kind === 'fill'}>{shown?.kind === 'fill' && <FillCollab data={data} collabId={shown.id} onClose={() => setDialog(null)} />}</Presence>
    </div>
  );
}
