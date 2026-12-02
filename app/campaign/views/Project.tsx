import { confirmAsk } from '../../motion';
// 单个项目：项目头、阶段条、接下来要做的事；右栏是工具、预算、协同、素材、动态。
import { useRef, useState } from 'react';
import { Check, ArrowUpRight, ChevronDown, Pencil } from 'lucide-react';
import { STAGES, TEMPLATES, TEAM_ROLES } from '../core/templates.js';
import { confirmedLaunchIds, budgetSummary, currentNode, daysBetween, formatMoney, formatPct } from '../core/metrics.js';
import { canEditNode, canEditProject } from '../core/actions.js';
import { NODE_TOOL, TOOL_LABEL, toolProject } from '../core/bridge.js';
import { api, q } from '../store';
import { Avatar, Bar, CollabChip, Dot, dateCN, relDue, toast } from '../ui';
import { Num, useFlip } from '../../motion';
import { changeStatus } from '../Inspector';
import { href } from '../route';
import type { CNode, Data, OpenTool, Person, Project as P, ToolId } from '../types';
import type { ToolStatus } from '../toolStatus';

type Props = {
  data: Data; today: string; me: Person | null; project: P; selected: string | null;
  onSelect: (id: string | null) => void; openTool: OpenTool; tools: ToolStatus; onFill: (collabId: string) => void;
  onEdit: () => void; onBudget: () => void;
};

export default function ProjectView({ data, today, me, project: p, selected, onSelect, openTool, tools, onFill, onEdit, onBudget }: Props) {
  const [role, setRole] = useState('');
  const [stage, setStage] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [showBacklog, setShowBacklog] = useState(false);
  const Q = q(data);
  const nodes = Q.nodesOf(p.id);
  const cur = currentNode(nodes);
  const dl = daysBetween(today, p.launchDate);

  const keep = (n: CNode) => (!stage || n.stage === stage) && (!role || (role === 'me' ? n.ownerId === me?.id : n.role === role));
  const list = nodes.filter(keep);
  const open = list.filter((n) => n.status !== 'done' && !n.backlog).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const backlog = list.filter((n) => n.status !== 'done' && n.backlog);
  const canProject = !!me && canEditProject(data, me.id, p);
  const done = list.filter((n) => n.status === 'done');
  const wd = new Date(`${today}T00:00:00`);
  const we = 6 - ((wd.getDay() + 6) % 7);
  const groups: Array<[string, (x: number) => boolean, string]> = [
    ['逾期', (x) => x < 0, 'bad'], ['本周', (x) => x >= 0 && x <= we, ''], ['下周', (x) => x > we && x <= we + 7, ''], ['之后', (x) => x > we + 7, ''],
  ];
  const filters = [role ? (role === 'me' ? '只看我的' : `只看${role}`) : '', stage ? `只看${stage}` : ''].filter(Boolean);
  const go = (tool: ToolId) => openTool(tool, toolProject(p));

  // 点勾的那一刻就给回应（勾变实心、行变淡），服务器确认后行再收走
  const [completing, setCompleting] = useState<string[]>([]);
  const done1 = async (n: CNode) => {
    if (completing.includes(n.id)) return;
    setCompleting((x) => [...x, n.id]);
    try { await changeStatus(n, 'done', {}, `「${n.name}」已完成`); } finally { setCompleting((x) => x.filter((id) => id !== n.id)); }
  };
  const [clearing, setClearing] = useState(false);
  const doneAll = async () => {
    if (clearing) return;
    if (!await confirmAsk({title: `将这 ${backlog.length} 个模板节点全部标为完成？`, body: '完成记录会计入本周周报。', ok: '确认完成', cancel: '取消'})) return;
    setClearing(true);
    try { for (const n of backlog) await api.setNodeStatus({ nodeId: n.id, status: 'done' }); toast(`${backlog.length} 个节点已标完成`); }
    catch (e) { toast((e as Error).message, true); } finally { setClearing(false); }
  };
  const listRef = useRef<HTMLElement>(null);
  useFlip(listRef, [...open.map((n) => n.id), '|', ...backlog.map((n) => n.id), '|', ...(showDone ? done.map((n) => n.id) : [])].join(','));

  const row = (n: CNode) => {
    const r = relDue(n, today);
    const can = !!me && canEditNode(data, me.id, n);
    const tool = NODE_TOOL[(n.templateName || n.name) as keyof typeof NODE_TOOL] as ToolId | undefined;
    const extra = n.blockedReason ? <span className="bad">{n.blockedReason}</span> : n.note || '';
    return (
      <div key={n.id} data-flip={n.id} className={`cm-nr ${n.id === selected ? 'sel' : ''} ${n.status === 'done' ? 'is-done' : ''} ${completing.includes(n.id) ? 'is-completing' : ''}`} onClick={() => onSelect(n.id === selected ? null : n.id)}
        role="button" tabIndex={0} aria-pressed={n.id === selected} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onSelect(n.id === selected ? null : n.id); } }}>
        <Dot status={n.status} />
        <div className="cm-nr-main">
          <div className="cm-nr-t">{n.name}</div>
          <div className="cm-nr-s">{Q.name(n.ownerId)} · {n.role}{n.collabDept ? ` · 协同${n.collabDept}` : ''}{extra ? <> · {extra}</> : null}</div>
        </div>
        <div className="cm-nr-act" onClick={(e) => e.stopPropagation()}>
          {tool && n.status !== 'done' && <button className="cm-link-btn" onClick={() => go(tool)}>去{TOOL_LABEL[tool]}<ArrowUpRight size={13} /></button>}
          {can && n.status !== 'done' && <button className="cm-check" title="标记完成" aria-label={`把「${n.name}」标记完成`} onClick={() => void done1(n)}><Check size={14} /></button>}
        </div>
        <div className="cm-nr-due"><span className={r.tone}>{r.text}</span><i>{dateCN(n.dueDate)}</i></div>
      </div>
    );
  };

  // 右栏
  const b = budgetSummary(Q.budgetOf(p.id));
  const collabs = Q.collabsOf(p.id).filter((c) => c.status !== '已完成');
  const finals = Q.assetsOf(p.id).filter((a) => a.status === '定稿');
  const pending = Q.assetsOf(p.id).filter((a) => ['待审', '草稿'].includes(a.status)).length;
  const calc = tools.calculator.get(p.id);
  const brief = tools.briefing.get(p.id);
  const copy = tools.copydesk(p.id);
  const toolRows: Array<[ToolId, string, boolean]> = [
    ['calculator', calc ? (calc.submitted ? `提报 ${formatMoney(calc.submitted)} · ${calc.days || 7} 天` : '已建项目，还没提报目标') : '还没测算', !!calc],
    ['briefing', brief ? (brief.pages ? `宣讲稿 ${brief.pages} 页` : '已建，资料待整理') : '还没做宣讲', !!brief],
    ['copydesk', copy ? `已选定 ${copy.chosen} / ${copy.fields} 格` : '还没写文案', !!copy],
  ];
  const team = p.team || {};

  return (
    <div className={`cm-project ${selected ? 'inspecting' : ''}`}>
      <div className="cm-ph">
        <div className="cm-ph-row">
          <div style={{ minWidth: 0 }}>
            <div className="cm-eyebrow">{TEMPLATES[p.template].label} · {p.grade} 级 · {p.status} · {p.code}</div>
            <div className="cm-title-row"><h1 className="cm-title">{p.name}</h1>{canProject && <button className="cm-edit-btn" onClick={onEdit}><Pencil size={13} />编辑</button>}</div>
          </div>
          <div className="cm-when">
            {p.status === '已归档' ? <span className="cm-when-t">已归档</span> : !p.launchDate || !confirmedLaunchIds(data).has(p.id) ? <span className="cm-when-t">上线待确认</span> : <>
              <b><Num value={dl > 0 ? dl : dl === 0 ? '今' : -dl + 1} /></b>
              <span className="cm-when-t">{dl > 0 ? '天后上线' : dl === 0 ? '天上线' : `已上线 · 第 ${-dl + 1} 天`}<i>{dateCN(p.launchDate, true)}</i></span>
            </>}
          </div>
        </div>
        <div className="cm-ph-row2">
          <div className="cm-team">
            {TEAM_ROLES.map((r) => {
              const id = team[r] || (r === '策划' ? p.ownerId : '');
              if (!id) return canProject ? <button key={r} className="cm-tm empty" onClick={onEdit}><span className="cm-avatar" style={{ width: 24, height: 24, fontSize: 12 }}>+</span><span className="who"><b>未指定</b>{r}</span></button> : null;
              return (
                <button key={r} className={`cm-tm ${role === r ? 'on' : ''} ${id === me?.id ? 'me' : ''}`} onClick={() => setRole(role === r ? '' : r)}>
                  <Avatar data={data} id={id} /><span className="who"><b>{Q.name(id)}</b>{r}</span>
                </button>
              );
            })}
          </div>
          <div className="cm-links">
            {p.chatName && <span>飞书 · {p.chatName}</span>}
            {Object.entries(p.links || {}).filter(([, v]) => v).map(([k, v]) => <a key={k} href={v} target="_blank" rel="noopener noreferrer">{k} ↗</a>)}
          </div>
        </div>
      </div>

      <nav className="cm-stages" aria-label="阶段">
        {STAGES.map((s: string) => {
          const ns = nodes.filter((n) => n.stage === s);
          const d = ns.filter((n) => n.status === 'done').length;
          const state = ns.length && d === ns.length ? 'done' : cur && cur.stage === s ? 'now' : '';
          const risk = ns.some((n) => n.status === 'blocked' || (n.status !== 'done' && !n.backlog && daysBetween(n.dueDate, today) > 0));
          return (
            <button key={s} className={`cm-sb ${state} ${stage === s ? 'on' : ''}`} disabled={!ns.length} onClick={() => setStage(stage === s ? '' : s)} aria-pressed={stage === s} >
              <i><u style={{ width: `${ns.length ? (d / ns.length) * 100 : 0}%` }} /></i>
              <span>{state === 'done' ? '✓ ' : ''}{s}{risk && <em className="cm-dot-r" />}</span>
              <small>{ns.length ? <><Num value={d} />/{ns.length}</> : '—'}</small>
            </button>
          );
        })}
      </nav>

      <div className="cm-pgrid">
        <section className="cm-next" ref={listRef}>
          <div className="cm-next-h">
            <h3>接下来</h3><span className="muted"><Num value={open.length} /> 件没做完</span><span className="grow" />
            {filters.length > 0 && <button className="cm-clear" onClick={() => { setRole(''); setStage(''); }}>{filters.join(' · ')} ✕</button>}
            {me && role !== 'me' && <button className="cm-mine" onClick={() => setRole('me')}>只看我的</button>}
          </div>
          {open.length ? groups.map(([label, test, tone]) => {
            const g = open.filter((n) => test(daysBetween(today, n.dueDate)));
            return g.length ? <div key={label}><div className={`cm-ng ${tone}`}>{label}</div>{g.map(row)}</div> : null;
          }) : !backlog.length && <div className="cm-empty">{nodes.length ? '当前没有待办' : '尚未排期，可在「编辑」中填写上线日期。'}</div>}
          {backlog.length > 0 && <div className="cm-backlog">
            <button className="cm-show-done" onClick={() => setShowBacklog(!showBacklog)} aria-expanded={showBacklog}><ChevronDown size={13} className="cm-chev" />待确认的模板节点 <Num value={backlog.length} /> 个</button>
            {me && backlog.every(n => canEditNode(data, me.id, n)) && <button className="cm-txt-btn" disabled={clearing} onClick={() => void doneAll()}>{clearing ? '正在标记…' : '全部标完成'}</button>}
            {showBacklog && <div className="cm-backlog-l">{backlog.map(row)}</div>}
          </div>}
          {done.length > 0 && <>
            <button className="cm-show-done" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}><ChevronDown size={13} className="cm-chev" />{showDone ? '收起' : '显示'}已完成的 <Num value={done.length} /> 个</button>
            {showDone && <><div className="cm-ng">已完成</div>{done.map(row)}</>}
          </>}
        </section>

        <aside className="cm-side">
          <section className="cm-fs">
            <div className="cm-fs-h">在其他工具里</div>
            {toolRows.map(([tool, text, started]) => (
              <button key={tool} className={`cm-tool ${started ? 'started' : ''}`} onClick={() => go(tool)}>
                <b>{TOOL_LABEL[tool]}</b><span>{text}</span><ArrowUpRight size={14} />
              </button>
            ))}
          </section>
          <section className="cm-fs">
            <div className="cm-fs-h">预算{canProject && <button className="cm-txt-btn" onClick={onBudget}>{b.budget ? '编辑' : '设置'}</button>}</div>
            {b.budget || Q.budgetOf(p.id).length ? <>
            <div className="cm-money"><b className={b.remaining < 0 ? 'bad' : ''}><Num value={b.remaining}>{formatMoney(Math.abs(b.remaining))}</Num></b><span className="muted">{b.remaining < 0 ? '超出' : '还剩'}</span></div>
            <div style={{ margin: '10px 0 6px' }}><Bar b={b} /></div>
            <div className="cm-xs muted">总 {formatMoney(b.budget)} · 已用 {formatPct(b.usage)}{b.separate.budget ? ` · 另批 ${formatMoney(b.separate.budget)}` : ''}</div>
            {Q.budgetOf(p.id).length > 1 && <div className="cm-blines">{Q.budgetOf(p.id).map((l) => <div key={l.id}><span>{l.category}{l.item ? ` · ${l.item}` : ''}</span><b>{formatMoney(l.committed + l.paid)} / {formatMoney(l.budget)}</b></div>)}</div>}
            </> : <div className="faint cm-sm">未设预算</div>}
          </section>
          <section className="cm-fs">
            <div className="cm-fs-h">在等别人<span className="faint">{collabs.length || ''}</span></div>
            {collabs.length ? collabs.map((c) => (
              <div key={c.id} className="cm-cl">
                <div className="cm-cl-t">{c.item}</div>
                <div className="cm-cl-s"><CollabChip status={c.status} /><span>{c.contact}</span><span className="grow" />
                  <CollabActions status={c.status} id={c.id} onFill={onFill} />
                </div>
              </div>
            )) : <div className="faint cm-sm">—</div>}
          </section>
          <section className="cm-fs">
            <div className="cm-fs-h">定稿素材<a href={href.tab('assets', { project: p.id })}>全部{pending ? ` · ${pending} 个待审` : ''} →</a></div>
            {finals.length ? finals.map((a) => (
              <a key={a.id} className="cm-as" href={a.url} target="_blank" rel="noopener noreferrer"><span className={`cm-glyph t-${a.type}`}>{a.type.slice(0, 2)}</span><span className="cm-as-t">{a.title}</span><ArrowUpRight size={13} className="faint" /></a>
            )) : <div className="faint cm-sm">—</div>}
          </section>
          <Feed data={data} pid={p.id} />
        </aside>
      </div>
    </div>
  );
}

const ACTS: Record<string, Array<[string, string]>> = { 待处理: [['start', '开始处理']], 处理中: [['fill', '回填']], 待确认: [['confirm', '确认'], ['reject', '退回']] };
const DONE_TEXT: Record<string, string> = { start: '已开始处理', confirm: '已确认，协同完成', reject: '已退回给协同方' };
export function CollabActions({ status, id, onFill, big }: { status: string; id: string; onFill: (id: string) => void; big?: boolean }) {
  const [busy, setBusy] = useState('');
  const act = async (a: string) => {
    if (a === 'fill') { onFill(id); return; }
    if (busy) return;
    setBusy(a);
    try { await api.advanceCollab({ collabId: id, action: a }); toast(DONE_TEXT[a] || '已更新'); } catch (e) { toast((e as Error).message, true); } finally { setBusy(''); }
  };
  return <>{(ACTS[status] || []).map(([a, l]) => <button key={a} disabled={!!busy} className={big ? `cm-btn s ${a === 'confirm' ? 'primary' : ''}` : 'cm-txt-btn'} onClick={() => act(a)}>{busy === a ? '…' : l}</button>)}</>;
}

function Feed({ data, pid }: { data: Data; pid: string }) {
  const [open, setOpen] = useState(false);
  const Q = q(data);
  const logs = data.logs.filter((l) => l.projectId === pid).map((l) => ({ at: l.at, op: l.operatorId, text: `${l.operatorId ? Q.name(l.operatorId) : 'Agent'} ${l.action}`, detail: l.detail, agent: l.source === 'agent' }));
  const daily = data.dailySummaries.filter((x) => x.projectId === pid).map((x) => ({ at: `${x.date} 21:00`, op: null, text: 'Agent 晚间日报', detail: x.text, agent: true }));
  const feed = [...logs, ...daily].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="cm-fs">
      <button className="cm-fs-h cm-fs-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>动态<span className="faint">{feed.length} 条 <ChevronDown size={12} className="cm-chev" /></span></button>
      <div className={`cm-reveal ${open ? 'open' : ''}`}><div inert={!open}>
        {feed.slice(0, 8).map((f, i) => (
          <div key={i} className="cm-fd">{f.op ? <Avatar data={data} id={f.op} /> : <span className="cm-ai">AI</span>}
            <div><b>{f.text}</b>{f.agent && f.op && <span className="cm-chip warn tiny">经 Agent</span>}<div className="cm-xs muted">{f.detail}</div><div className="cm-xs faint">{f.at.slice(5)}</div></div></div>
        ))}
      </div></div>
    </section>
  );
}
