// 全站指标口径，只在这里算。页面和接口都调这里，不准各算各的。
// 天数一律用自然日。

const DAY = 86400000;

export function todayISO() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** b - a 的自然日 */
export function daysBetween(a, b) {
  return Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / DAY);
}

// 未经填报的模板节点只供排期参考，沿用旧数据中的状态、备注和审稿轮次判断。
export function hasNodeInput(node) {
  return node.scheduleConfirmed === true || node.status !== 'todo' || Boolean(node.note?.trim()) || node.reviewRound > 0;
}

export function confirmedLaunchIds(data) {
  const ids = new Set(data.projects.filter(p => p.launchDateConfirmed).map(p => p.id));
  for (const n of data.nodes) {
    if ((n.templateName || n.name) === '上线' && hasNodeInput(n)) ids.add(n.projectId);
  }
  return ids;
}

export function markBacklog(data) {
  for (const n of data.nodes) n.backlog = !hasNodeInput(n);
  return data;
}

/** 逾期：到期日 < 今天，且状态 ≠ 已完成。按已填报节点统计。 */
export function overdueDays(node, today) {
  if (node.status === 'done' || !hasNodeInput(node)) return 0;
  const d = daysBetween(node.dueDate, today);
  return d > 0 ? d : 0;
}

export const isOverdue = (node, today) => overdueDays(node, today) > 0;

/** 延期完成天数：只作历史记录，不进逾期统计 */
export function lateDoneDays(node) {
  if (node.status !== 'done' || !node.doneAt) return 0;
  const d = daysBetween(node.dueDate, node.doneAt);
  return d > 0 ? d : 0;
}

/** 节点按期率：已到期节点里按时完成的比例。分母为 0 返回 null（页面显示「—」） */
export function onTimeRate(nodes, today) {
  const due = nodes.filter((n) => hasNodeInput(n) && daysBetween(n.dueDate, today) > 0);
  if (due.length === 0) return null;
  const ok = due.filter((n) => n.status === 'done' && lateDoneDays(n) === 0).length;
  return ok / due.length;
}

export function progress(nodes) {
  const done = nodes.filter((n) => n.status === 'done').length;
  return { done, total: nodes.length, ratio: nodes.length ? done / nodes.length : 0 };
}

/** 当前节点：按模板顺序第一个没完成的 */
export function currentNode(nodes) {
  // 阶段只随已填报的节点推进。
  return nodes.find((n) => n.status !== 'done' && hasNodeInput(n)) || null;
}

export function launchLabel(project, today) {
  const diff = daysBetween(today, project.launchDate);
  if (diff > 0) return { text: `距上线 ${diff} 天`, tone: diff <= 14 ? 'amber' : 'muted' };
  if (diff === 0) return { text: '今天上线', tone: 'green' };
  return { text: `上线第 ${-diff + 1} 天`, tone: 'green' };
}

/** 预算：使用率 = (已承诺 + 已付) / 预算，不含另行审批 */
export function budgetSummary(lines) {
  const sum = (arr, k) => arr.reduce((s, l) => s + (Number(l[k]) || 0), 0);
  const main = lines.filter((l) => !l.separateApproval);
  const separate = lines.filter((l) => l.separateApproval);
  const budget = sum(main, 'budget');
  const committed = sum(main, 'committed');
  const paid = sum(main, 'paid');
  const used = committed + paid;
  const usage = budget > 0 ? used / budget : null;
  let level = 'ok';
  if (usage !== null && usage > 1) level = 'over';
  else if (usage !== null && usage >= 0.8) level = 'warn';
  return {
    budget,
    committed,
    paid,
    remaining: budget - used,
    usage,
    level,
    separate: { budget: sum(separate, 'budget'), used: sum(separate, 'committed') + sum(separate, 'paid') },
  };
}

export const OPEN_COLLAB = ['待处理', '处理中', '待确认'];

export function isActiveProject(p) {
  return p.status !== '已归档';
}

export function dashboardKpis(data, today) {
  markBacklog(data);
  const active = data.projects.filter(isActiveProject);
  const activeIds = new Set(active.map((p) => p.id));
  const nodes = data.nodes.filter((n) => activeIds.has(n.projectId));
  const scheduled = confirmedLaunchIds(data);
  const budget = budgetSummary(data.budgetLines.filter((l) => activeIds.has(l.projectId)));
  return {
    // 在推项目：所有未归档项目（含复盘中）
    activeProjects: active.length,
    reviewing: active.filter((p) => p.status === '复盘中').length,
    // 30 天内上线：0 ≤ 上线日 − 今天 ≤ 30
    launchSoon: active.filter((p) => {
      const d = daysBetween(today, p.launchDate);
      return scheduled.has(p.id) && d >= 0 && d <= 30;
    }),
    overdueNodes: nodes.filter((n) => isOverdue(n, today)),
    blockedNodes: nodes.filter((n) => n.status === 'blocked'),
    openCollabs: data.collabs.filter((c) => OPEN_COLLAB.includes(c.status)),
    budget,
  };
}

export function formatMoney(yuan) {
  if (yuan === null || yuan === undefined) return '—';
  const abs = Math.abs(yuan);
  if (abs >= 10000) return `${(yuan / 10000).toFixed(abs >= 1e6 ? 0 : 1).replace(/\.0$/, '')} 万`;
  return `${yuan.toLocaleString('zh-CN')} 元`;
}

export function formatPct(r) {
  return r === null || r === undefined ? '—' : `${Math.round(r * 100)}%`;
}
