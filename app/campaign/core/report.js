// 周报：网页预览和 Agent 推送用同一份内容
import { addDays } from './templates.js';
import {
  budgetSummary, daysBetween, isActiveProject, isOverdue, OPEN_COLLAB, overdueDays, formatPct, hasNodeInput, confirmedLaunchIds,
} from './metrics.js';

function weekRange(today) {
  const d = new Date(`${today}T00:00:00`);
  const dow = (d.getDay() + 6) % 7; // 周一 = 0
  const start = addDays(today, -dow);
  return { start, end: addDays(start, 6), nextStart: addDays(start, 7), nextEnd: addDays(start, 13) };
}

const inRange = (date, a, b) => date >= a && date <= b;

export function buildWeeklyReport(data, today) {
  const w = weekRange(today);
  const pName = Object.fromEntries(data.projects.map((p) => [p.id, p.name]));
  const person = Object.fromEntries(data.people.map((u) => [u.id, u.name]));
  const active = data.projects.filter(isActiveProject);
  const activeIds = new Set(active.map((p) => p.id));
  const nodes = data.nodes.filter((n) => activeIds.has(n.projectId));

  // 建项会自动倒排节点。只有实际填过的节点进入周报，避免一个节点的更新带出整份模板。
  const reportedNodes = nodes.filter(hasNodeInput);
  const confirmed = confirmedLaunchIds(data);
  const scheduled = active.filter((p) => confirmed.has(p.id));
  const launchThisWeek = scheduled.filter((p) => inRange(p.launchDate, w.start, w.end));
  const launchNextWeek = scheduled.filter((p) => inRange(p.launchDate, w.nextStart, w.nextEnd));
  const doneThisWeek = nodes.filter((n) => n.status === 'done' && n.doneAt && inRange(n.doneAt, w.start, w.end));
  const overdue = reportedNodes.filter((n) => isOverdue(n, today)).sort((a, b) => overdueDays(b, today) - overdueDays(a, today));
  const blocked = nodes.filter((n) => n.status === 'blocked');
  const openCollabs = data.collabs.filter((c) => activeIds.has(c.projectId) && OPEN_COLLAB.includes(c.status));
  const budgetAlerts = active
    .map((p) => ({ p, b: budgetSummary(data.budgetLines.filter((l) => l.projectId === p.id)) }))
    .filter(({ b }) => b.level !== 'ok');

  const sections = [
    {
      title: '上线安排',
      items: [
        ...launchThisWeek.map((p) => `本周上线：${p.name}（${p.launchDate.slice(5)}）`),
        ...launchNextWeek.map((p) => `下周上线：${p.name}（${p.launchDate.slice(5)}）`),
      ],
      empty: '本周和下周都没有项目上线',
    },
    {
      title: '本周完成',
      items: doneThisWeek.map((n) => `${pName[n.projectId]} · ${n.name}`),
      empty: '本周还没有完成的节点',
    },
    {
      title: '逾期节点',
      items: overdue.map((n) => `${pName[n.projectId]} · ${n.name}，逾期 ${overdueDays(n, today)} 天（${person[n.ownerId] || '未指定'}）`),
      empty: '没有逾期节点',
    },
    {
      title: '卡点和待协同',
      items: [
        ...blocked.map((n) => `卡点：${pName[n.projectId]} · ${n.name}：${n.blockedReason || '未写原因'}`),
        ...openCollabs.map((c) => `协同${c.status}：${pName[c.projectId]} · ${c.item}（${c.contact}，已等 ${daysBetween(c.createdAt, today)} 天）`),
      ],
      empty: '没有卡点和待协同',
    },
    {
      title: '预算预警',
      items: budgetAlerts.map(({ p, b }) => `${p.name}：已用 ${formatPct(b.usage)}${b.level === 'over' ? '，已超预算' : ''}`),
      empty: '没有项目超过 80%',
    },
  ];

  const md = [
    `# 营销部周报 ${w.start} ~ ${w.end}`,
    '',
    ...sections.flatMap((s) => [`## ${s.title}`, ...(s.items.length ? s.items.map((i) => `- ${i}`) : [`- ${s.empty}`]), '']),
  ].join('\n');

  return { range: w, sections, md };
}
