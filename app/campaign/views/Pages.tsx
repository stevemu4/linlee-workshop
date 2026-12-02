// 全览下面的几个列表页：待办、协同、素材、预算、周报、档案
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, ChevronDown, Copy } from 'lucide-react';
import { TEMPLATES, TEAM_ROLES } from '../core/templates.js';
import { canEditProject } from '../core/actions.js';
import { budgetSummary, daysBetween, formatMoney, formatPct, isActiveProject, progress } from '../core/metrics.js';
import { buildWeeklyReport } from '../core/report.js';
import { q } from '../store';
import { Avatar, Bar, Chip, Dot, Grade, ProjectChip, dateCN, relDue, toast } from '../ui';
import { CollabActions } from './Project';
import { Num, useFlip, useIndicator } from '../../motion';
import type { BudgetLine, Data, Person } from '../types';

type Base = { data: Data; today: string; onOpenProject: (id: string, node?: string) => void };

function Head({ title, aside }: { title: string; aside?: ReactNode }) {
  return <div className="cm-head"><h1 className="cm-title">{title}</h1>{aside && <div className="cm-head-aside">{aside}</div>}</div>;
}

// ---------- 待办 ----------
export function Todo({ data, today, me, onOpenProject }: Base & { me: Person | null }) {
  const [who, setWho] = useState<string>(me ? 'me' : '');
  const w = who === 'me' && !me ? '' : who;
  const Q = q(data);
  const ids = new Set(data.projects.filter(isActiveProject).map((p) => p.id));
  const match = (n: { ownerId: string; role: string }, k = w) => (k === 'me' ? n.ownerId === me?.id : !k || n.role === k);
  const open = data.nodes.filter((n) => ids.has(n.projectId) && n.status !== 'done' && !n.backlog);
  const nodes = open.filter((n) => match(n)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const wd = new Date(`${today}T00:00:00`);
  const we = 6 - ((wd.getDay() + 6) % 7);
  const groups: Array<[string, (d: number) => boolean, string]> = [['逾期', (d) => d < 0, 'bad'], ['本周', (d) => d >= 0 && d <= we, ''], ['下周', (d) => d > we && d <= we + 7, ''], ['之后', (d) => d > we + 7, '']];
  const tabs: Array<[string, string]> = [...(me ? [['me', `我的 · ${me.name}`] as [string, string]] : []), ['', '全部'], ...TEAM_ROLES.map((r: string) => [r, r] as [string, string])];
  const listRef = useRef<HTMLElement>(null);
  useFlip(listRef, nodes.map((n) => n.id).join(','));
  return (
    <div className="cm-page">
      <Head title={w === 'me' ? `${me!.name} 的待办` : w ? `${w}的待办` : '全部待办'} />
      <div className="cm-pills">{tabs.map(([k, l]) => <button key={k} className={w === k ? 'on' : ''} aria-pressed={w === k} onClick={() => setWho(k)}>{l}<span><Num value={open.filter((n) => match(n, k)).length} /></span></button>)}</div>
      <section className="cm-card cm-flip-box" ref={listRef}>
        {nodes.length ? groups.map(([label, test, tone]) => {
          const list = nodes.filter((n) => test(daysBetween(today, n.dueDate)));
          if (!list.length) return null;
          const shown = label === '之后' ? list.slice(0, 12) : list;
          return <div key={label}><div className={`cm-ng ${tone}`}>{label}<span>{list.length}</span></div>
            {shown.map((n) => {
              const p = Q.project(n.projectId)!;
              const r = relDue(n, today);
              return (
                <button key={n.id} data-flip={n.id} className="cm-todo" onClick={() => onOpenProject(p.id, n.id)}>
                  <Dot status={n.status} />
                  <span className="t"><b>{n.name}</b><small>{n.stage} · {n.role}{n.blockedReason ? <> · <span className="bad">{n.blockedReason}</span></> : n.note ? ` · ${n.note}` : ''}</small></span>
                  <span className="p"><Grade g={p.grade} /> {p.name}</span>
                  <Avatar data={data} id={n.ownerId} />
                  <span className="d">{dateCN(n.dueDate)}<small className={r.tone}>{r.text}</small></span>
                </button>
              );
            })}
            {list.length > shown.length && <div className="cm-xs faint cm-more">+{list.length - shown.length}</div>}
          </div>;
        }) : <div className="cm-empty">没有待办</div>}
      </section>
    </div>
  );
}

// ---------- 协同 ----------
const COLS = ['待处理', '处理中', '待确认', '已完成'];
export function Collab({ data, today, onOpenProject, onFill }: Base & { onFill: (id: string) => void }) {
  const [dept, setDept] = useState('');
  const [kw, setKw] = useState('');
  const Q = q(data);
  const depts = [...new Set(data.collabs.map((c) => c.toDept))];
  const list = data.collabs.filter((c) => (!dept || c.toDept === dept) && (!kw || `${c.item}${c.contact}${Q.project(c.projectId)?.name}`.includes(kw)));
  const boardRef = useRef<HTMLDivElement>(null);
  useFlip(boardRef, list.map((c) => `${c.id}:${c.status}`).join(','));
  return (
    <div className="cm-page">
      <Head title="跨部门协同" aside={<input className="cm-input" type="search" placeholder="搜项目、事项、接口人" value={kw} onChange={(e) => setKw(e.target.value.trim())} />} />
      <div className="cm-pills"><button className={dept ? '' : 'on'} aria-pressed={!dept} onClick={() => setDept('')}>全部</button>{depts.map((d) => <button key={d} className={dept === d ? 'on' : ''} aria-pressed={dept === d} onClick={() => setDept(d)}>{d}</button>)}</div>
      <div className="cm-kanban" ref={boardRef}>
        {COLS.map((s) => {
          const cs = list.filter((c) => c.status === s);
          return (
            <div key={s} className="cm-kcol">
              <div className="cm-kcol-h">{s}<span><Num value={cs.length} /></span></div>
              {cs.map((c) => {
                const p = Q.project(c.projectId)!;
                const waited = c.status === '已完成' ? null : daysBetween(c.createdAt, today);
                return (
                  <div key={c.id} data-flip={c.id} className="cm-kcard">
                    <button className="cm-kp" onClick={() => onOpenProject(p.id)}><Grade g={p.grade} />{p.name} · {c.nodeName}</button>
                    <div className="cm-kt">{c.item}</div>
                    <div className="cm-row6"><Chip tone={c.isExternal ? 'warn' : 'good'}>{c.toDept}</Chip><span className="cm-xs muted">接口人 {c.contact}</span></div>
                    {c.result && <div className="cm-kr">{c.result}</div>}
                    <div className="cm-kf"><span>{Q.name(c.fromId)} 发起 · {waited !== null ? <span className={waited >= 3 ? 'bad' : ''}>已等 {waited} 天</span> : `${c.confirmedAt?.slice(5) || ''} 完成`}</span>
                      <span className="cm-row6"><CollabActions status={c.status} id={c.id} onFill={onFill} big /></span></div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- 素材 ----------
const TYPES = ['KV', '门店物料', '文案', '周边', '方案', '战报', '视频', 'IP 素材'];
const ASSET_TONE: Record<string, string> = { 定稿: 'good', 待审: 'warn', 草稿: '', 作废: 'line' };
export function Assets({ data, onOpenProject, project, setProject }: Base & { project: string; setProject: (id: string) => void }) {
  const [type, setType] = useState('');
  const [status, setStatus] = useState('定稿');
  const [kw, setKw] = useState('');
  const Q = q(data);
  const list = data.assets.filter((a) => (!type || a.type === type) && (!status || a.status === status) && (!project || a.projectId === project) && (!kw || `${a.title}${Q.project(a.projectId)?.name}`.includes(kw)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const gridRef = useRef<HTMLDivElement>(null), segRef = useRef<HTMLDivElement>(null);
  useFlip(gridRef, list.map((a) => a.id).join(','));
  useIndicator(segRef, 'button.on', status);
  return (
    <div className="cm-page">
      <Head title="素材" aside={<>
        <select className="cm-input" value={project} onChange={(e) => setProject(e.target.value)}><option value="">全部项目</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input className="cm-input" type="search" placeholder="搜标题" value={kw} onChange={(e) => setKw(e.target.value.trim())} /></>} />
      <div className="cm-toolbar">
        <div className="cm-pills"><button className={type ? '' : 'on'} aria-pressed={!type} onClick={() => setType('')}>全部类型</button>{TYPES.filter((t) => data.assets.some((a) => a.type === t)).map((t) => <button key={t} className={type === t ? 'on' : ''} aria-pressed={type === t} onClick={() => setType(t)}>{t}</button>)}</div>
        <div className="cm-seg" ref={segRef}><span className="m-ind" aria-hidden="true" />{['定稿', '待审', '草稿', ''].map((s) => <button key={s || 'all'} className={status === s ? 'on' : ''} aria-pressed={status === s} onClick={() => setStatus(s)}>{s || '全部'}</button>)}</div>
      </div>
      {list.length ? <div className="cm-assets" ref={gridRef}>{list.map((a) => (
        <article key={a.id} data-flip={a.id} className={`cm-asset ${a.status === '作废' ? 'void' : ''}`}>
          <div className={`cm-cover t-${a.type.replace(' ', '')}`}><b>{a.type}</b><Chip tone={ASSET_TONE[a.status]}>{a.status}</Chip></div>
          <div className="cm-asset-b"><div className="at">{a.title}</div>
            <button className="cm-kp" onClick={() => onOpenProject(a.projectId)}>{Q.project(a.projectId)?.name} · {a.version}</button>
            <div className="af"><span className="cm-row6"><Avatar data={data} id={a.ownerId} size={20} />{Q.name(a.ownerId)} · {dateCN(a.updatedAt)}</span>
              <a className="cm-icon" href={a.url} target="_blank" rel="noopener noreferrer" title="在新窗口打开素材" aria-label={`打开素材：${a.title}`}><ArrowUpRight size={14} /></a></div></div>
        </article>
      ))}</div> : <div className="cm-card cm-empty cm-view">没有素材{(type || status || project || kw) && <button className="cm-txt-btn" onClick={() => { setType(''); setStatus(''); setKw(''); setProject(''); }}>清掉筛选</button>}</div>}
    </div>
  );
}

// ---------- 预算 ----------
export function Budget({ data, onOpenProject, me, onEditBudget }: Base & { me: Person | null; onEditBudget: (id: string) => void }) {
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const Q = q(data);
  const rows = data.projects.filter((p) => archived || isActiveProject(p)).map((p) => ({ p, lines: Q.budgetOf(p.id), b: budgetSummary(Q.budgetOf(p.id)) }))
    .sort((a, b) => (b.b.usage ?? -1) - (a.b.usage ?? -1));
  const total = budgetSummary(rows.flatMap((r) => r.lines));
  const sep = rows.reduce((s, r) => s + r.b.separate.budget, 0);
  const big = (label: string, raw: number, v: string, cls = '') => <div><div className="muted cm-sm">{label}</div><div className={`cm-bignum ${cls}`}><Num value={raw}>{v}</Num></div></div>;
  const segRef = useRef<HTMLDivElement>(null);
  useIndicator(segRef, 'button.on', archived);
  return (
    <div className="cm-page">
      <Head title="预算"
        aside={<div className="cm-seg" ref={segRef}><span className="m-ind" aria-hidden="true" /><button className={archived ? '' : 'on'} aria-pressed={!archived} onClick={() => setArchived(false)}>在推</button><button className={archived ? 'on' : ''} aria-pressed={archived} onClick={() => setArchived(true)}>含归档</button></div>} />
      <section className="cm-card cm-btotal">
        {big('总预算', total.budget, formatMoney(total.budget))}{big('已承诺', total.committed, formatMoney(total.committed))}{big('已付', total.paid, formatMoney(total.paid))}{big('剩余', total.remaining, formatMoney(total.remaining), total.remaining < 0 ? 'bad' : '')}
        <div><div className="muted cm-sm cm-between"><span>整体使用 {formatPct(total.usage)}</span>{sep > 0 && <span>另行审批 {formatMoney(sep)}</span>}</div><div style={{ marginTop: 12 }}><Bar b={total} /></div></div>
      </section>
      <section className="cm-card" style={{ marginTop: 16 }}>
        <div className="cm-brow head"><span>项目</span><span>使用情况</span><span className="r">预算</span><span className="r">已承诺</span><span className="r">已付</span><span className="r">使用率</span></div>
        {rows.map(({ p, lines, b }) => {
          const isOpen = open.includes(p.id);
          return <div key={p.id}>
            <button className="cm-brow" onClick={() => setOpen(isOpen ? open.filter((x) => x !== p.id) : [...open, p.id])} aria-expanded={isOpen}>
              <span className="nm"><b><ChevronDown size={13} className="cm-chev" />{p.name}</b><span className="cm-row6"><Grade g={p.grade} /><ProjectChip status={p.status} />{b.separate.budget > 0 && <Chip tone="warn">另批 {formatMoney(b.separate.budget)}</Chip>}</span></span>
              <Bar b={b} />
              <span className="r">{formatMoney(b.budget)}</span><span className="r">{formatMoney(b.committed)}</span><span className="r">{formatMoney(b.paid)}</span>
              <span className={`r strong ${b.level === 'over' ? 'bad' : b.level === 'warn' ? 'warn' : ''}`}>{formatPct(b.usage)}</span>
            </button>
            <div className={`cm-reveal ${isOpen ? 'open' : ''}`}><div inert={!isOpen}><div className="cm-bdetail"><table><thead><tr><th>科目</th><th>事项</th><th>预算</th><th>已承诺</th><th>已付</th><th>剩余</th></tr></thead><tbody>
              {lines.map((l: BudgetLine) => { const rem = l.budget - l.committed - l.paid; return <tr key={l.id}><td>{l.category}{l.separateApproval && <Chip tone="warn">另批</Chip>}</td><td>{l.item}</td><td>{formatMoney(l.budget)}</td><td>{formatMoney(l.committed)}</td><td>{formatMoney(l.paid)}</td><td className={rem < 0 ? 'bad' : ''}>{formatMoney(rem)}</td></tr>; })}
            </tbody></table><div className="cm-row6">{me && canEditProject(data, me.id, p) && <button className="cm-btn s" onClick={() => onEditBudget(p.id)}>编辑明细</button>}<button className="cm-txt-btn" onClick={() => onOpenProject(p.id)}>打开项目 →</button></div></div></div></div>
          </div>;
        })}
      </section>
    </div>
  );
}

// ---------- 周报 ----------
export function Report({ data, today }: Base) {
  const r = buildWeeklyReport(data, today);
  const Q = q(data);
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); }, [copied]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(r.md); setCopied(true); toast('已复制，可以直接贴到飞书'); } catch { toast('浏览器不让复制，请选中正文复制', true); }
  };
  return (
    <div className="cm-page">
      <Head title="本周周报" aside={<button className="cm-btn" onClick={copy}><span className="cm-swap-icon" key={copied ? 'y' : 'n'}>{copied ? <Check size={14} className="good" /> : <Copy size={14} />}</span>{copied ? '已复制' : '复制 Markdown'}</button>} />
      <div className="cm-report">
        <article className="cm-paper">
          <div className="cm-eyebrow">林里品牌营销部</div>
          <h2>营销部周报</h2><div className="muted cm-sm">{dateCN(r.range.start)} – {dateCN(r.range.end)}</div>
          {r.sections.map((s: { title: string; items: string[]; empty: string }) => <section key={s.title}><h3>{s.title}<span>{s.items.length}</span></h3>
            <ul>{s.items.length ? s.items.map((i, n) => <li key={n}>{i}</li>) : <li className="none">{s.empty}</li>}</ul></section>)}
        </article>
        <div className="cm-stack">
          <section className="cm-card cm-pad"><div className="cm-fs-h">推送</div><div className="cm-row6"><span className="cm-ai">AI</span><div><b>项目管理 Agent</b><div className="cm-xs muted">每周一 09:30 · 营销部群（未接入）</div></div></div></section>
          {data.dailySummaries.length > 0 && <section className="cm-card cm-pad"><div className="cm-fs-h">Agent 晚间日报</div>
            {data.dailySummaries.map((d, i) => <div key={i} className="cm-fd"><span className="cm-ai">AI</span><div><b>{Q.project(d.projectId)?.name}</b> <span className="faint cm-xs">{dateCN(d.date)}</span><div className="cm-xs muted">{d.text}</div></div></div>)}</section>}
          <section className="cm-card cm-pad"><div className="cm-fs-h">最近操作</div>
            {data.logs.slice(0, 8).map((l, i) => <div key={i} className="cm-fd">{l.operatorId ? <Avatar data={data} id={l.operatorId} /> : <span className="cm-ai">AI</span>}
              <div><b>{l.operatorId ? Q.name(l.operatorId) : 'Agent'}</b> <span className="muted">{l.action}</span>{l.source === 'agent' && l.operatorId && <span className="cm-chip warn tiny">经 Agent</span>}<div className="cm-xs">{l.projectId ? l.target.replace(`${l.projectId} · `, '') : l.target}</div><div className="cm-xs faint">{l.detail} · {l.at.slice(5)}</div></div></div>)}</section>
        </div>
      </div>
    </div>
  );
}

// ---------- 档案 ----------
export function Archive({ data, onOpenProject }: Base) {
  const [status, setStatus] = useState('');
  const [kw, setKw] = useState('');
  const Q = q(data);
  const list = data.projects.slice().sort((a, b) => b.launchDate.localeCompare(a.launchDate)).filter((p) => (!status || p.status === status) && (!kw || `${p.name}${p.code}`.includes(kw)));
  const segRef = useRef<HTMLDivElement>(null), bodyRef = useRef<HTMLTableSectionElement>(null);
  useIndicator(segRef, 'button.on', status);
  useFlip(bodyRef, list.map((p) => p.id).join(','), { ghosts: false });
  return (
    <div className="cm-page">
      <Head title="项目档案" aside={<>
        <div className="cm-seg" ref={segRef}><span className="m-ind" aria-hidden="true" />{['', '筹备中', '进行中', '复盘中', '已归档'].map((s) => <button key={s || 'all'} className={status === s ? 'on' : ''} aria-pressed={status === s} onClick={() => setStatus(s)}>{s || '全部'}</button>)}</div>
        <input className="cm-input" type="search" placeholder="项目名或编号" value={kw} onChange={(e) => setKw(e.target.value.trim())} /></>} />
      <section className="cm-card cm-scroll"><table className="cm-tbl">
        <thead><tr><th>项目</th><th>上线</th><th>负责人</th><th>状态</th><th>进度</th><th>文档</th><th className="r">实付</th></tr></thead>
        <tbody ref={bodyRef} className="cm-flip-box">{list.map((p) => {
          const pr = progress(Q.nodesOf(p.id));
          return <tr key={p.id} data-flip={p.id} onClick={() => onOpenProject(p.id)}>
            <td><div className="cm-row6"><Grade g={p.grade} /><b>{p.name}</b></div><div className="cm-xs faint">{TEMPLATES[p.template].label} · {p.code}</div></td>
            <td>{dateCN(p.launchDate)}<div className="cm-xs faint">{p.launchDate.slice(0, 4)}</div></td>
            <td><Avatar data={data} id={p.ownerId} /></td><td><ProjectChip status={p.status} /></td><td>{pr.done}/{pr.total}</td>
            <td onClick={(e) => e.stopPropagation()}><div className="cm-docs">{Object.entries(p.links || {}).map(([k, v]) => v ? <a key={k} href={v} target="_blank" rel="noopener noreferrer">{k} ↗</a> : <span key={k}>{k}</span>)}</div></td>
            <td className="r">{formatMoney(budgetSummary(Q.budgetOf(p.id)).paid)}</td>
          </tr>;
        })}</tbody></table></section>
    </div>
  );
}
