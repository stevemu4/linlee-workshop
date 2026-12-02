// 项目管理和其他工具对接的回归：同一个项目 ID、级别类型映射、读其他工具状态、需要关注。
import test from 'node:test';
import assert from 'node:assert/strict';

import { createMockData, MOCK_TODAY } from '../app/campaign/core/mock.js';
import { createProject } from '../app/campaign/core/actions.js';
import { attentionItems, projectRisk } from '../app/campaign/core/attention.js';
import {
  calculatorLevel, calculatorTag, fromCalculator, toolProject, validToolProject,
  readCalculatorProjects, readCopydeskDraft, copydeskKey, briefingStatus, NODE_TOOL,
} from '../app/campaign/core/bridge.js';

const ctx = (operatorId) => ({ operatorId, source: 'web', today: MOCK_TODAY, now: `${MOCK_TODAY} 10:00` });

test('等级、模板和测算台的级别、类型互相对得上', () => {
  assert.equal(calculatorLevel('S+'), 'S');
  assert.equal(calculatorLevel('A'), 'A');
  assert.equal(calculatorLevel(''), '未分级');
  assert.equal(calculatorTag('ip'), 'IP联名');
  assert.equal(calculatorTag('launch'), '纯产品');
  assert.deepEqual(fromCalculator({ level: 'S', tag: 'IP联名' }), { grade: 'S', template: 'ip' });
  assert.deepEqual(fromCalculator({ level: '未分级', tag: '纯产品' }), { grade: 'A', template: 'launch' });
});

test('发给其他工具的只有 ID、名称、上线日、级别、类型', () => {
  const p = createMockData().projects.find((x) => x.id === 'P05');
  const t = toolProject(p);
  assert.deepEqual(Object.keys(t).sort(), ['id', 'launch', 'level', 'name', 'tag']);
  assert.equal(t.level, 'S');
  assert.ok(validToolProject(t));
  assert.equal(validToolProject({ ...t, id: 'a b' }), false);
  assert.equal(validToolProject({ ...t, id: 'x'.repeat(101) }), false);
});

test('读测算台项目表：坏数据当没有', () => {
  assert.deepEqual(readCalculatorProjects('not json'), []);
  assert.deepEqual(readCalculatorProjects(JSON.stringify({ format: 'other', projects: [] })), []);
  const raw = JSON.stringify({ format: 'linlee-projects', version: 3, projects: [
    { id: 'abc', name: '草莓', target: { name: '草莓', level: 'A', tag: '纯产品', launch: '2026-12-03', N: 7, submitted: 3200000 }, updatedAt: '2026-11-19T10:00:00Z' },
    { id: '', target: {} },
  ] });
  const list = readCalculatorProjects(raw);
  assert.equal(list.length, 1);
  assert.equal(list[0].submitted, 3200000);
  assert.equal(list[0].days, 7);
});

test('读文案台草稿和宣讲台记录', () => {
  const draft = { rows: [{ fields: [{ cands: [{ st: 's' }] }, { cands: [{ st: 'c' }] }] }, { fields: [], ducks: [{ prof: { cands: [{ st: 's' }] } }] }] };
  assert.deepEqual(readCopydeskDraft(JSON.stringify(draft)), { fields: 3, chosen: 2 });
  assert.equal(readCopydeskDraft('nope'), null);
  assert.equal(copydeskKey('P02'), 'linleework-copydesk-preview-v1:project%3AP02');
  assert.deepEqual(briefingStatus({ pages: [1, 2, 3], generatedAt: 'x' }), { pages: 3, generatedAt: 'x', updatedAt: '' });
  assert.equal(briefingStatus(undefined), null);
});

test('节点直接对应到工具', () => {
  assert.equal(NODE_TOOL['目标测算'], 'calculator');
  assert.equal(NODE_TOOL['门店宣讲'], 'briefing');
  assert.equal(NODE_TOOL['自媒体内容制作'], 'copydesk');
});

test('从测算台带进来的项目沿用原 ID，重复带入会被拦下', () => {
  const d = createMockData();
  const p = createProject(d, { id: 'calc-uuid-1', name: '黄皮', template: 'launch', launchDate: '2027-06-17' }, ctx('u01'));
  assert.equal(p.id, 'calc-uuid-1');
  assert.ok(d.nodes.some((n) => n.projectId === 'calc-uuid-1'));
  assert.throws(() => createProject(d, { id: 'calc-uuid-1', name: '黄皮', template: 'launch', launchDate: '2027-06-17' }, ctx('u01')), (e) => e.status === 409);
  assert.throws(() => createProject(d, { id: 'bad id', name: 'x', template: 'launch', launchDate: '2027-06-17' }, ctx('u01')), /ID/);
  // 不带 ID 时照旧编号
  const q = createProject(d, { name: '普通', template: 'moment', launchDate: '2027-06-17' }, ctx('u01'));
  assert.match(q.id, /^P\d+$/);
});

test('需要关注：按项目、角色、个人筛', () => {
  const d = createMockData();
  const all = attentionItems(d, MOCK_TODAY);
  assert.equal(all[0].tone, 'bad');
  assert.ok(all.some((i) => i.kind === 'budget'));
  const p02 = attentionItems(d, MOCK_TODAY, { projectId: 'P02' });
  assert.ok(p02.every((i) => !i.target.project || i.target.project === 'P02'));
  const media = attentionItems(d, MOCK_TODAY, { role: '自媒体' });
  assert.ok(!media.some((i) => i.kind === 'budget'));
  const mine = attentionItems(d, MOCK_TODAY, { personId: 'u03' });
  assert.ok(mine.some((i) => i.title.includes('自媒体内容制作')));
  assert.equal(projectRisk(d, MOCK_TODAY, 'P04'), 'bad');
  assert.equal(projectRisk(d, MOCK_TODAY, 'P08'), '');
});
