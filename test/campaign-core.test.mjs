// 口径和权限的回归测试。改 metrics.js / actions.js 前后都跑一下：npm test
import test from 'node:test';
import assert from 'node:assert/strict';

import { createMockData, MOCK_TODAY } from '../app/campaign/core/mock.js';
import { overdueDays, onTimeRate, budgetSummary, launchLabel, dashboardKpis, lateDoneDays } from '../app/campaign/core/metrics.js';
import { setNodeStatus, createProject, advanceCollab, ActionError } from '../app/campaign/core/actions.js';
import { TEMPLATES, buildNodes } from '../app/campaign/core/templates.js';
import { buildWeeklyReport } from '../app/campaign/core/report.js';

const ctx = (operatorId) => ({ operatorId, source: 'web', today: MOCK_TODAY, now: `${MOCK_TODAY} 10:00` });

test('已完成的节点不算逾期，只记延期完成', () => {
  const node = { dueDate: '2026-11-01', status: 'done', doneAt: '2026-11-05' };
  assert.equal(overdueDays(node, '2026-11-20'), 0);
  assert.equal(lateDoneDays(node), 4);
  assert.equal(overdueDays({ ...node, status: 'doing', doneAt: null }, '2026-11-20'), 19);
});

test('到期当天不算逾期', () => {
  assert.equal(overdueDays({ dueDate: '2026-11-20', status: 'doing' }, '2026-11-20'), 0);
});

test('按期率分母为 0 返回 null（页面显示「—」）', () => {
  assert.equal(onTimeRate([{ dueDate: '2026-12-01', status: 'todo' }], '2026-11-20'), null);
});

test('预算使用率不含另行审批，超 100% 标红', () => {
  const b = budgetSummary([
    { budget: 100, committed: 50, paid: 55, separateApproval: false },
    { budget: 1000, committed: 0, paid: 0, separateApproval: true },
  ]);
  assert.equal(b.level, 'over');
  assert.equal(b.budget, 100);
  assert.equal(b.separate.budget, 1000);
  assert.equal(budgetSummary([]).usage, null);
});

test('上线标签', () => {
  assert.equal(launchLabel({ launchDate: '2026-11-25' }, '2026-11-20').text, '距上线 5 天');
  assert.equal(launchLabel({ launchDate: '2026-11-20' }, '2026-11-20').text, '今天上线');
  assert.equal(launchLabel({ launchDate: '2026-11-18' }, '2026-11-20').text, '上线第 3 天');
});

test('模板生成的节点数量和到期日', () => {
  const nodes = buildNodes({ id: 'X', template: 'ip', launchDate: '2027-01-15', ownerId: 'u01' });
  assert.equal(nodes.length, TEMPLATES.ip.nodes.length);
  assert.equal(nodes[0].name, '目标测算');
  assert.equal(nodes[0].dueDate, '2026-10-17'); // T-90
});

test('模拟数据的 KPI 跟页面预期一致', () => {
  const d = createMockData();
  const k = dashboardKpis(d, MOCK_TODAY);
  assert.equal(k.overdueNodes.length, 1);
  assert.equal(k.blockedNodes.length, 1);
  assert.deepEqual(k.launchSoon.map((p) => p.id), ['P02', 'P03']);
});

test('没有操作人不能改', () => {
  const d = createMockData();
  assert.throws(() => setNodeStatus(d, { nodeId: d.nodes[0].id, status: 'done' }, ctx(null)), (e) => e instanceof ActionError && e.status === 401);
});

test('不是负责人不能改别人的节点', () => {
  const d = createMockData();
  const node = d.nodes.find((n) => n.projectId === 'P02' && n.role === '策划');
  assert.throws(() => setNodeStatus(d, { nodeId: node.id, status: 'done' }, ctx('u04')), (e) => e.status === 403);
});

test('标记卡点必须写原因', () => {
  const d = createMockData();
  const node = d.nodes.find((n) => n.projectId === 'P02' && n.status === 'doing');
  assert.throws(() => setNodeStatus(d, { nodeId: node.id, status: 'blocked' }, ctx('u01')), /原因/);
  setNodeStatus(d, { nodeId: node.id, status: 'blocked', blockedReason: '等法务' }, ctx('u01'));
  assert.equal(node.status, 'blocked');
  assert.equal(d.logs[0].projectId, 'P02');
});

test('建项目按模板生成节点', () => {
  const d = createMockData();
  const before = d.nodes.length;
  const p = createProject(d, { name: '测试项目', template: 'moment', launchDate: '2027-05-01', budgetWan: '20' }, ctx('u01'));
  assert.equal(d.nodes.length - before, TEMPLATES.moment.nodes.length);
  assert.match(p.code, /^YX20261120\d{3}$/);
  // 投放、自媒体也能建项目
  const p2 = createProject(d, { name: '投放自己发起', template: 'moment', launchDate: '2027-05-01' }, ctx('u04'));
  assert.equal(p2.ownerId, 'u04');
});

test('节点按角色派给项目组里的人', () => {
  const d = createMockData();
  const p = createProject(d, { name: '组队测试', template: 'launch', launchDate: '2027-05-01', team_策划: 'u01', team_自媒体: 'u07', team_投放: 'u08', team_设计: 'u05' }, ctx('u07'));
  const nodes = d.nodes.filter((n) => n.projectId === p.id);
  for (const n of nodes) assert.equal(n.ownerId, p.team[n.role], n.name);
  assert.ok(nodes.some((n) => n.role === '自媒体') && nodes.some((n) => n.role === '投放'));
});

test('协同只能由发起人确认', () => {
  const d = createMockData();
  assert.throws(() => advanceCollab(d, { collabId: 'C05', action: 'confirm' }, ctx('u08')), (e) => e.status === 403);
  advanceCollab(d, { collabId: 'C05', action: 'confirm' }, ctx('u01'));
  assert.equal(d.collabs.find((c) => c.id === 'C05').status, '已完成');
  assert.throws(() => advanceCollab(d, { collabId: 'C02', action: 'fill', result: ' ' }, ctx('u03')), /结果/);
});

test('周报能生成且包含逾期节点', () => {
  const r = buildWeeklyReport(createMockData(), MOCK_TODAY);
  assert.match(r.md, /逾期节点/);
  assert.match(r.md, /自媒体内容制作，逾期 2 天/);
});

test('空白项目的模板排期不会产生周报，填报一个节点只计一条', () => {
  const data = { people: createMockData().people, projects: [], nodes: [], logs: [], collabs: [], budgetLines: [] };
  const form = { name: '芭乐', template: 'launch', launchDate: '2026-11-27' };
  const project = createProject(data, form, ctx('u01'));
  delete project.launchDateConfirmed; // 旧版已迁入共享空间的项目
  const report = () => buildWeeklyReport(data, '2026-11-25');
  assert.equal(data.nodes.length, 21);
  assert.equal(data.nodes.filter(n => n.dueDate < '2026-11-25').length, 15);
  assert.deepEqual(report().sections.map(s => s.items.length), [0, 0, 0, 0, 0]);
  assert.doesNotMatch(report().md, /芭乐/);
  setNodeStatus(data, { nodeId: data.nodes[0].id, note: '已开始核对' }, ctx('u01'));
  assert.deepEqual(report().sections.map(s => s.items.length), [0, 0, 1, 0, 0]);
  const launch = data.nodes.find(n => n.name === '上线');
  setNodeStatus(data, { nodeId: launch.id, status: 'doing' }, ctx('u01'));
  assert.match(report().md, /本周上线：芭乐/);
  createProject(data, { ...form, name: '手填日期', launchDateSource: 'manual' }, ctx('u01'));
  createProject(data, { ...form, name: '测算台带入', launchDateSource: 'prefill' }, ctx('u01'));
  assert.match(report().md, /本周上线：手填日期/);
  assert.doesNotMatch(report().md, /测算台带入/);
});

// ---------- 编辑：项目信息、项目组、节点、预算 ----------
import { updateProject, updateNode, saveBudgetLine } from '../app/campaign/core/actions.js';
import { markBacklog, isOverdue } from '../app/campaign/core/metrics.js';
import { attentionItems } from '../app/campaign/core/attention.js';

function blankBoard() {
  const d = createMockData();
  d.projects = []; d.nodes = []; d.collabs = []; d.assets = []; d.budgetLines = []; d.logs = []; d.dailySummaries = [];
  return d;
}

test('改上线日：勾平移时未完成节点一起挪，「上线」节点总对齐', () => {
  const d = blankBoard();
  const p = createProject(d, { name: '芭乐', template: 'launch', launchDate: '2026-12-20', team_策划: 'u01' }, ctx('u01'));
  const first = d.nodes.find((n) => n.projectId === p.id && n.name === '目标测算');
  setNodeStatus(d, { nodeId: first.id, status: 'done' }, ctx('u01'));
  const kv = d.nodes.find((n) => n.projectId === p.id && n.name === '主 KV 设计');
  const kvBefore = kv.dueDate;
  updateProject(d, { projectId: p.id, launchDate: '2026-12-30', shiftNodes: true }, ctx('u01'));
  assert.equal(p.launchDate, '2026-12-30');
  assert.equal(d.nodes.find((n) => n.projectId === p.id && n.name === '上线').dueDate, '2026-12-30');
  assert.equal(kv.dueDate, addDaysT(kvBefore, 10));
  assert.equal(first.dueDate, '2026-10-06', '已完成的节点不动');
  updateProject(d, { projectId: p.id, launchDate: '2027-01-05' }, ctx('u01'));
  assert.equal(kv.dueDate, addDaysT(kvBefore, 10), '不勾平移只改上线节点');
  assert.equal(d.nodes.find((n) => n.projectId === p.id && n.name === '上线').dueDate, '2027-01-05');
});

function addDaysT(iso, n) { const x = new Date(`${iso}T00:00:00`); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); }

test('换项目组成员：没完成的该角色节点跟着换人', () => {
  const d = blankBoard();
  const p = createProject(d, { name: '芭乐', template: 'launch', launchDate: '2026-12-20', team_策划: 'u01', team_自媒体: 'u03' }, ctx('u01'));
  const own = d.nodes.filter((n) => n.projectId === p.id && n.role === '自媒体');
  setNodeStatus(d, { nodeId: own[0].id, status: 'done' }, ctx('u01'));
  updateProject(d, { projectId: p.id, team_自媒体: 'u07', team_投放: 'u04', name: '芭乐 · 冬季', grade: 'S' }, ctx('u01'));
  assert.equal(own[0].ownerId, 'u03', '已完成的不改');
  assert.ok(own.slice(1).every((n) => n.ownerId === 'u07'));
  assert.ok(d.nodes.filter((n) => n.projectId === p.id && n.role === '投放').every((n) => n.ownerId === 'u04'));
  assert.equal(p.name, '芭乐 · 冬季'); assert.equal(p.grade, 'S');
  assert.equal(d.logs[0].action, '修改项目');
});

test('项目组外的人不能改项目；链接要是 http(s)', () => {
  const d = blankBoard();
  const p = createProject(d, { name: '芭乐', template: 'launch', launchDate: '2026-12-20', team_策划: 'u01' }, ctx('u01'));
  assert.throws(() => updateProject(d, { projectId: p.id, name: 'x' }, ctx('u04')), (e) => e instanceof ActionError && e.status === 403);
  assert.throws(() => updateProject(d, { projectId: p.id, link_方案: 'javascript:alert(1)' }, ctx('u01')), ActionError);
  updateProject(d, { projectId: p.id, link_方案: 'https://feishu.cn/docx/abc' }, ctx('u06'));
  assert.equal(p.links.方案, 'https://feishu.cn/docx/abc');
});

test('改节点到期日和负责人', () => {
  const d = blankBoard();
  const p = createProject(d, { name: '芭乐', template: 'launch', launchDate: '2026-12-20', team_策划: 'u01' }, ctx('u01'));
  const n = d.nodes.find((x) => x.projectId === p.id && x.name === '主 KV 设计');
  updateNode(d, { nodeId: n.id, dueDate: '2026-12-01', ownerId: 'u05' }, ctx('u01'));
  assert.equal(n.dueDate, '2026-12-01'); assert.equal(n.ownerId, 'u05');
  assert.throws(() => updateNode(d, { nodeId: n.id, dueDate: '12/01' }, ctx('u01')), ActionError);
});

test('预算明细：新增、修改、删除', () => {
  const d = blankBoard();
  const p = createProject(d, { name: '芭乐', template: 'launch', launchDate: '2026-12-20', team_策划: 'u01', budgetWan: '50' }, ctx('u01'));
  const row = saveBudgetLine(d, { projectId: p.id, category: '投放', item: '达人种草', budget: 200000, committed: 50000 }, ctx('u01'));
  assert.equal(d.budgetLines.filter((l) => l.projectId === p.id).length, 2);
  saveBudgetLine(d, { projectId: p.id, lineId: row.id, category: '投放', item: '达人种草', budget: 200000, committed: 80000, paid: 20000 }, ctx('u01'));
  assert.equal(budgetSummary(d.budgetLines.filter((l) => l.projectId === p.id)).committed, 80000);
  assert.throws(() => saveBudgetLine(d, { projectId: p.id, budget: -1 }, ctx('u01')), ActionError);
  saveBudgetLine(d, { projectId: p.id, lineId: row.id, remove: true }, ctx('u01'));
  assert.equal(d.budgetLines.filter((l) => l.projectId === p.id).length, 1);
});

test('建项前就过期的模板节点不算逾期、不进关注；动过之后回到正常口径', () => {
  const d = blankBoard();
  // 11/24 建项、11/27 上线：模板倒排出的 9–11 月节点里，只有建项当天及以后到期的才算数
  const p = createProject(d, { name: '芭乐', template: 'launch', launchDate: '2026-11-27', team_策划: 'u01' }, { ...ctx('u01'), today: '2026-11-24' });
  markBacklog(d);
  const nodes = d.nodes.filter((n) => n.projectId === p.id);
  const names = () => dashboardKpis(d, '2026-11-25').overdueNodes.map((n) => n.name);
  assert.deepEqual(names(), []);
  assert.deepEqual(attentionItems(d, '2026-11-25').filter((i) => i.kind === 'overdue').map((i) => i.title), []);
  assert.equal(nodes.filter((n) => n.backlog).length, 21);
  const kv = nodes.find((n) => n.name === '主 KV 设计');
  setNodeStatus(d, { nodeId: kv.id, status: 'doing' }, ctx('u01'));
  assert.deepEqual(names().sort(), ['主 KV 设计'], '开始做了就按到期日算');
  const legal = nodes.find((n) => n.name === '法务审核');
  updateNode(d, { nodeId: legal.id, dueDate: '2026-11-26' }, ctx('u01'));
  markBacklog(d);
  assert.equal(legal.backlog, false);
  assert.equal(isOverdue(legal, '2026-11-25'), false);
});

test('只填名称可建空白项目，补上线日仅生成一套建议，手填日期才产生节点待办', () => {
  const d = blankBoard(), actor = ctx('u01'), today = '2026-11-25';
  const p = createProject(d, {name:'空白项目',template:'launch'}, actor);
  assert.equal(d.nodes.length, 0);
  assert.equal(dashboardKpis(d,today).launchSoon.length, 0);
  assert.ok(buildWeeklyReport(d,today).sections.every(s => s.items.length === 0));
  const edit = { projectId:p.id,launchDate:'2026-11-27',team_设计:'u05' };
  updateProject(d,edit,actor);
  updateProject(d,edit,actor);
  assert.equal(d.nodes.length,21);
  assert.equal(dashboardKpis(d,today).overdueNodes.length,0);
  assert.equal(dashboardKpis(d,today).launchSoon.length,1);
  assert.ok(d.nodes.every(n=>n.backlog));
  updateNode(d,{nodeId:d.nodes[0].id,dueDate:'2026-11-20'},actor);
  assert.equal(dashboardKpis(d,today).overdueNodes.length,1);
  assert.equal(buildWeeklyReport(d,today).sections.find(s=>s.title==='逾期节点').items.length,1);
});

test('带入的日期需确认，确认原日期后周报与全览同步', () => {
  const d = blankBoard(), actor = ctx('u01');
  const p = createProject(d,{name:'带入',template:'ip',launchDate:'2026-11-27',launchDateSource:'prefill'},actor);
  const today='2026-11-25';
  assert.equal(dashboardKpis(d,today).launchSoon.length,0);
  assert.deepEqual(attentionItems(d,today),[]);
  updateProject(d,{projectId:p.id,confirmLaunch:true},actor);
  assert.equal(dashboardKpis(d,today).launchSoon.length,1);
  assert.deepEqual(buildWeeklyReport(d,today).sections.map(s=>s.items.length),[1,0,0,0,0]);
  assert.throws(()=>updateProject(d,{projectId:p.id,launchDate:'2026-02-31'},actor),ActionError);
});
