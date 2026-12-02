// 「需要关注」：把散在各处的风险收成一条队列。纯函数，口径全部来自 metrics.js。
import {
  budgetSummary, daysBetween, isActiveProject, isOverdue, overdueDays, OPEN_COLLAB, formatPct, markBacklog, confirmedLaunchIds,
} from './metrics.js';

const ORDER = { bad: 0, warn: 1, good: 2 };

/**
 * opts.projectId：只看一个项目
 * opts.role：只看某个角色相关的（策划 / 自媒体 / 投放 / 设计）
 * opts.personId：只看某个人负责的节点和发起的协同
 * 返回的 target：{ project, node? } 或 { tab }，由界面决定怎么跳。
 */
export function attentionItems(data, today, opts = {}) {
  markBacklog(data);
  const active = data.projects.filter(isActiveProject).filter((p) => !opts.projectId || p.id === opts.projectId);
  const ids = new Set(active.map((p) => p.id));
  const name = (id) => data.projects.find((p) => p.id === id)?.name || '';
  const person = (id) => data.people.find((u) => u.id === id);
  const items = [];

  for (const n of data.nodes) {
    if (!ids.has(n.projectId)) continue;
    if (opts.role && n.role !== opts.role) continue;
    if (opts.personId && n.ownerId !== opts.personId) continue;
    if (n.status === 'blocked') {
      items.push({ kind: 'blocked', tone: 'bad', mark: '卡', title: `${n.name} 卡住了`, sub: `${name(n.projectId)} · ${n.blockedReason || '没写原因'}`, target: { project: n.projectId, node: n.id }, w: 100 });
    } else if (isOverdue(n, today)) {
      const od = overdueDays(n, today);
      items.push({ kind: 'overdue', tone: 'bad', mark: '逾', title: `${n.name} 逾期 ${od} 天`, sub: `${name(n.projectId)} · ${person(n.ownerId)?.name || '未指定'}`, target: { project: n.projectId, node: n.id }, w: 90 + od });
    } else if (n.status === 'pending') {
      items.push({ kind: 'blocked', tone: 'warn', mark: '确', title: `${n.name} 等确认`, sub: `${name(n.projectId)} · ${n.note || person(n.ownerId)?.name || ''}`, target: { project: n.projectId, node: n.id }, w: 60 });
    }
  }

  for (const c of data.collabs) {
    if (!ids.has(c.projectId) || !OPEN_COLLAB.includes(c.status)) continue;
    if (opts.role && person(c.fromId)?.role !== opts.role) continue;
    if (opts.personId && c.fromId !== opts.personId) continue;
    const waited = daysBetween(c.createdAt, today);
    const tone = c.status === '待确认' || waited >= 3 ? 'warn' : 'good';
    items.push({ kind: 'collab', tone, mark: '协', title: c.status === '待确认' ? `${c.item}：等发起人确认` : c.item, sub: `${name(c.projectId)} · ${c.contact} · 已等 ${waited} 天`, target: { tab: 'collab' }, w: 40 + waited });
  }

  // 预算只给策划、投放看
  const showBudget = !opts.personId && (!opts.role || ['策划', '投放'].includes(opts.role));
  const scheduled = confirmedLaunchIds(data);
  for (const p of active) {
    const b = budgetSummary(data.budgetLines.filter((l) => l.projectId === p.id));
    if (showBudget && b.level === 'over') items.push({ kind: 'budget', tone: 'bad', mark: '预', title: `${p.name} 预算超了`, sub: `已用 ${formatPct(b.usage)}，超出 ${Math.round((-b.remaining / 10000) * 10) / 10} 万`, target: { tab: 'budget' }, w: 80 });
    else if (showBudget && b.level === 'warn') items.push({ kind: 'budget', tone: 'warn', mark: '预', title: `${p.name} 预算快用完`, sub: `已用 ${formatPct(b.usage)}`, target: { tab: 'budget' }, w: 50 });

    const dl = daysBetween(today, p.launchDate);
    if (scheduled.has(p.id) && dl >= 0 && dl <= 30 && !opts.personId) items.push({ kind: 'launch', tone: 'good', mark: '上', title: `${p.name} ${dl === 0 ? '今天上线' : `${dl} 天后上线`}`, sub: `${p.launchDate.slice(5).replace('-', '/')} · 负责人 ${person(p.ownerId)?.name || '未指定'}`, target: { project: p.id }, w: 30 - dl });
  }

  return items.sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || b.w - a.w);
}

/** 项目的风险色：卡点 / 逾期 bad，待确认 warn */
export function projectRisk(data, today, pid) {
  const nodes = data.nodes.filter((n) => n.projectId === pid);
  if (nodes.some((n) => n.status === 'blocked' || isOverdue(n, today))) return 'bad';
  if (nodes.some((n) => n.status === 'pending')) return 'warn';
  return '';
}
