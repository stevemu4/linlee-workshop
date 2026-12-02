// 全览：一张表看完部门所有项目——阶段、排期、卡点、预算；上面的指标就是这张表的筛选。
import { useRef, useState, type ReactNode } from 'react';
import { Plus, Download } from 'lucide-react';
import { STAGES, TEMPLATES, TEAM_ROLES } from '../core/templates.js';
import { confirmedLaunchIds, budgetSummary, currentNode, daysBetween, dashboardKpis, formatMoney, formatPct, isActiveProject, isOverdue, OPEN_COLLAB } from '../core/metrics.js';
import { attentionItems } from '../core/attention.js';
import { q } from '../store';
import { Avatar, Bar, Grade, dateCN, launchText } from '../ui';
import { Num, useFlip, useIndicator } from '../../motion';
import type { Attention, Data, Project } from '../types';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
type Kind = '' | 'launch' | 'overdue' | 'blocked' | 'budget';

/** 时间轴刻度：覆盖所有项目的节点区间，按整月 */
function scale(data: Data, projects: Project[]) {
  const Q = q(data);
  const span = (p: Project) => {
    const dates = Q.nodesOf(p.id).map((n) => n.dueDate).concat(p.launchDate).sort();
    return { start: dates[0], end: dates.at(-1)! };
  };
  const spans = new Map(projects.filter(p => p.launchDate).map((p) => [p.id, span(p)]));
  const all = [...spans.values()];
  if (!all.length) return null;
  const start = `${all.map((s) => s.start).sort()[0].slice(0, 7)}-01`;
  const endD = new Date(`${all.map((s) => s.end).sort().at(-1)!.slice(0, 7)}-01T00:00:00`);
  endD.setMonth(endD.getMonth() + 1);
  const total = daysBetween(start, iso(endD));
  const pos = (d: string) => `${Math.max(0, Math.min(1, daysBetween(start, d) / total)) * 100}%`;
  const months: Array<{ iso: string; label: string }> = [];
  for (const c = new Date(`${start}T00:00:00`); daysBetween(start, iso(c)) < total; c.setMonth(c.getMonth() + 1)) {
    months.push({ iso: iso(c), label: c.getMonth() === 0 ? `${String(c.getFullYear()).slice(2)}年1月` : `${c.getMonth() + 1}月` });
  }
  return { spans, pos, months, inRange: (d: string) => daysBetween(start, d) >= 0 && daysBetween(d, iso(endD)) >= 0 };
}

export default function Overview({ data, today, onOpenProject, onAttention, onNew, onSeed }: {
  data: Data; today: string; onOpenProject: (id: string) => void; onAttention: (a: Attention) => void; onNew: () => void; onSeed?: () => Promise<void>;
}) {
  const [seeding, setSeeding] = useState(false);
  const seed = onSeed && (async () => { setSeeding(true); try { await onSeed(); } finally { setSeeding(false); } });
  const [kind, setKind] = useState<Kind>('');
  const [role, setRole] = useState('');
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [moreAtt, setMoreAtt] = useState(false);
  const Q = q(data);
  const k = dashboardKpis(data, today);
  const confirmed = confirmedLaunchIds(data);
  const active = data.projects.filter(isActiveProject);
  const by = (s: string) => active.filter((p) => p.status === s).length;

  // 每个项目的一行数据
  const rowOf = (p: Project) => {
    const ns = Q.nodesOf(p.id);
    const overdue = ns.filter((n) => isOverdue(n, today));
    const blocked = ns.filter((n) => n.status === 'blocked');
    const collabs = Q.collabsOf(p.id).filter((c) => OPEN_COLLAB.includes(c.status));
    const b = budgetSummary(Q.budgetOf(p.id));
    const cur = currentNode(ns);
    const stageIdx = cur ? STAGES.indexOf(cur.stage) : STAGES.length;
    const done = ns.filter((n) => n.status === 'done').length;
    const dl = daysBetween(today, p.launchDate);
    return { p, ns, overdue, blocked, collabs, b, cur, stageIdx, done, dl };
  };
  type Row = ReturnType<typeof rowOf>;
  const match: Record<Kind, (r: Row) => boolean> = {
    '': () => true,
    launch: (r) => k.launchSoon.some((p: Project) => p.id === r.p.id),
    overdue: (r) => r.overdue.length > 0,
    blocked: (r) => r.blocked.length > 0 || r.collabs.length > 0,
    budget: (r) => r.b.level !== 'ok',
  };
  const rows = (scope === 'all' ? data.projects : active).map(rowOf).filter(match[kind])
    .sort((a, b) => Number(a.p.status === '已归档') - Number(b.p.status === '已归档') || a.p.launchDate.localeCompare(b.p.launchDate));
  const sc = scale(data, rows.map((r) => r.p));

  const items = (attentionItems(data, today, { role }) as Attention[]).filter((i) => !kind || i.kind === kind || (kind === 'blocked' && i.kind === 'collab'));
  const shownAtt = moreAtt ? items : items.slice(0, 6);

  const kpiRef = useRef<HTMLElement>(null), segRef = useRef<HTMLDivElement>(null), bodyRef = useRef<HTMLDivElement>(null), attRef = useRef<HTMLDivElement>(null);
  useIndicator(kpiRef, '.cm-kpi.on', kind);
  useIndicator(segRef, 'button.on', scope);
  useFlip(bodyRef, rows.map((r) => r.p.id).join(','));
  const attKey = (i: Attention) => `${i.kind}|${i.title}|${i.sub}`;
  useFlip(attRef, shownAtt.map(attKey).join(','));

  const cell = (key: Kind, label: string, value: ReactNode, sub: ReactNode, extra?: ReactNode) => (
    <button className={`cm-kpi ${kind === key ? 'on' : ''}`} onClick={() => setKind(kind === key ? '' : key)} aria-pressed={kind === key}>
      <span className="l">{label}</span><span className="v">{value}</span><span className="d">{sub}</span>{extra}
    </button>
  );
  const KIND: Record<string, string> = { launch: '30 天内上线', overdue: '有逾期', blocked: '有卡点 / 协同', budget: '预算预警' };

  return (
    <div className="cm-page">
      <div className="cm-head">
        <div><div className="cm-eyebrow">{dateCN(today, true)}</div><h1 className="cm-title"><Num value={active.length} /> 个在推项目</h1></div>
        <div className="cm-row6">
          {seed && <button className="cm-btn" disabled={seeding} onClick={() => void seed()}><Download size={15} />{seeding ? '正在载入…' : '载入 2026–27 项目'}</button>}
          <button className="cm-btn primary" onClick={onNew}><Plus size={15} />新项目</button>
        </div>
      </div>

      <section className="cm-card cm-kpis" ref={kpiRef}>
        <span className="m-ind" aria-hidden="true" />
        {cell('', '在推', <Num value={active.length} />, `筹备 ${by('筹备中')} · 进行 ${by('进行中')} · 复盘 ${by('复盘中')}`)}
        {cell('launch', '30 天内上线', <Num value={k.launchSoon.length} />, k.launchSoon.map((p: Project) => p.name).join('、') || '—')}
        {cell('overdue', '逾期节点', <span className={k.overdueNodes.length ? 'bad' : ''}><Num value={k.overdueNodes.length} /></span>, k.overdueNodes.map((n: { name: string }) => n.name).join('、') || '—')}
        {cell('blocked', '卡点 / 待协同', <><Num value={k.blockedNodes.length} /><small> / <Num value={k.openCollabs.length} /></small></>, k.blockedNodes.map((n: { name: string }) => n.name).join('、') || '—')}
        {cell('budget', '预算使用', <Num value={k.budget.usage ?? 0}>{formatPct(k.budget.usage)}</Num>, `${formatMoney(k.budget.committed + k.budget.paid)} / ${formatMoney(k.budget.budget)}`, <div style={{ marginTop: 8 }}><Bar b={k.budget} /></div>)}
      </section>

      <section className="cm-card cm-port">
        <div className="cm-card-h"><h3>项目</h3><span className="muted"><Num value={rows.length} /></span>
          {kind && <button className="cm-chip good" onClick={() => setKind('')}>{KIND[kind]} ✕</button>}
          <span className="grow" />
          <div className="cm-seg" ref={segRef}><span className="m-ind" aria-hidden="true" />
            <button className={scope === 'active' ? 'on' : ''} aria-pressed={scope === 'active'} onClick={() => setScope('active')}>在推</button>
            <button className={scope === 'all' ? 'on' : ''} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>含归档</button>
          </div>
        </div>
        <div className="cm-pt" role="table" aria-label="项目">
          <div className="cm-pt-r head" role="row">
            <span role="columnheader">项目</span><span role="columnheader">阶段</span>
            <span role="columnheader" className="cm-pt-lane">
              {sc?.months.filter((m, i) => (sc.months.length <= 8 || i % 2 === 0 || m.label.includes('年')) && Math.abs(daysBetween(m.iso, today)) > 12).map((m) => <i key={m.iso} style={{ left: sc.pos(m.iso) }}>{m.label}</i>)}
              {sc?.inRange(today) && <b className="cm-pt-today-l" style={{ left: sc.pos(today) }}>今天</b>}
            </span>
            <span role="columnheader">上线</span><span role="columnheader">风险</span><span role="columnheader">预算</span>
          </div>
          <div className="cm-flip-box" ref={bodyRef}>
            {rows.map((r) => {
              const s = sc?.spans.get(r.p.id);
              const archived = r.p.status === '已归档';
              const risks = [
                r.overdue.length ? <span key="o" className="cm-chip bad">逾期 {r.overdue.length}</span> : null,
                r.blocked.length ? <span key="b" className="cm-chip bad">卡点 {r.blocked.length}</span> : null,
                r.collabs.length ? <span key="c" className="cm-chip warn">协同 {r.collabs.length}</span> : null,
              ].filter(Boolean);
              return (
                <button key={r.p.id} data-flip={r.p.id} role="row" className={`cm-pt-r ${archived ? 'archived' : ''}`} onClick={() => onOpenProject(r.p.id)}>
                  <span className="cm-pt-name">
                    <Avatar data={data} id={r.p.ownerId} size={28} />
                    <span><b><Grade g={r.p.grade} />{r.p.name}</b><small>{TEMPLATES[r.p.template].label} · {Q.name(r.p.ownerId)}</small></span>
                  </span>
                  <span className="cm-pt-stage">
                    <b>{archived ? '已归档' : r.cur ? r.cur.stage : r.ns.length && r.done === r.ns.length ? '已完成' : '待排期'}</b>
                    <span className="cm-pips" aria-label={`${r.done}/${r.ns.length} 个节点完成`}>{STAGES.map((st: string, i: number) => { const sn = r.ns.filter((n) => n.stage === st); const all = sn.length > 0 && sn.every((n) => n.status === 'done'); return <i key={st} className={all ? 'done' : i === r.stageIdx ? 'now' : i < r.stageIdx && sn.length ? 'skip' : ''} title={st} />; })}</span>
                    <small>{r.done}/{r.ns.length}</small>
                  </span>
                  <span className="cm-pt-lane">
                    {sc && s ? <>{sc.months.map((m) => <i key={m.iso} className="grid" style={{ left: sc!.pos(m.iso) }} />)}
                    {sc!.inRange(today) && <i className="today" style={{ left: sc!.pos(today) }} />}
                    <em className="bar" style={{ left: sc!.pos(s.start), width: `calc(${sc!.pos(s.end)} - ${sc!.pos(s.start)})` }} title={`${dateCN(s.start)} – ${dateCN(s.end)}`}>
                      <u style={{ width: `${r.ns.length ? (r.done / r.ns.length) * 100 : 0}%` }} />
                    </em>
                    {[...r.overdue, ...r.blocked].map((n) => <i key={n.id} className="flag" style={{ left: sc!.pos(n.dueDate) }} title={n.name} />)}
                    <i className="launch" style={{ left: sc!.pos(r.p.launchDate) }} title={`上线 ${dateCN(r.p.launchDate)}`} /></> : <small>待排期</small>}
                  </span>
                  <span className="cm-pt-when"><b className={!archived && confirmed.has(r.p.id) && r.dl >= 0 && r.dl <= 7 ? 'soon' : ''}>{confirmed.has(r.p.id) ? launchText(r.p.launchDate, today, r.p.status) : '待确认'}</b><small>{dateCN(r.p.launchDate)}</small></span>
                  <span className="cm-pt-risk">{risks.length ? risks : <span className="faint">—</span>}</span>
                  <span className="cm-pt-money">{r.b.budget
                    ? <><span className="cm-between"><b className={r.b.level === 'over' ? 'bad' : r.b.level === 'warn' ? 'warn' : ''}>{formatPct(r.b.usage)}</b><small>{formatMoney(r.b.committed + r.b.paid)} / {formatMoney(r.b.budget)}</small></span><Bar b={r.b} /></>
                    : <span className="faint">未设预算</span>}</span>
                </button>
              );
            })}
            {!rows.length && <div className="cm-empty">{kind ? '这一类没有项目' : '还没有项目'}</div>}
          </div>
        </div>
      </section>

      <section className="cm-card cm-attn">
        <div className="cm-card-h"><h3>需要关注</h3><span className="muted"><Num value={items.length} /></span><span className="grow" />
          <select className="cm-mini" value={role} onChange={(e) => setRole(e.target.value)} aria-label="按角色看">
            <option value="">全部角色</option>{TEAM_ROLES.map((r: string) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        {items.length ? <div className="cm-attn-g cm-flip-box" ref={attRef}>{shownAtt.map((i) => (
          <button key={attKey(i)} data-flip={attKey(i)} className="cm-att" onClick={() => onAttention(i)}>
            <span className={`cm-mark ${i.tone}`}>{i.mark}</span><span className="txt"><b>{i.title}</b><small>{i.sub}</small></span><span className="faint">›</span>
          </button>
        ))}</div> : <div className="cm-empty">都处理好了</div>}
        {items.length > 6 && <button className="cm-show-done" onClick={() => setMoreAtt(!moreAtt)} aria-expanded={moreAtt}>{moreAtt ? '收起' : `展开全部 ${items.length} 条`}</button>}
      </section>
    </div>
  );
}
