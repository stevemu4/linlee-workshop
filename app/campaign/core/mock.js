// 模拟数据。项目名取自真实排期，但人名、金额、进度、链接都是假的，只用来看页面。
import { buildNodes } from './templates.js';

export const MOCK_TODAY = '2026-11-20';

import { people } from './people.js';

// 策划只有一个（Weizai 统筹所有项目）；自媒体、投放分两组：A 组 周一鸣 + 吴可，B 组 苏苏 + 何川；设计共用
const TEAM_A = { 策划: 'u01', 自媒体: 'u03', 投放: 'u04', 设计: 'u05' };
const TEAM_B = { 策划: 'u01', 自媒体: 'u07', 投放: 'u08', 设计: 'u05' };

const DOC = (slug) => `https://feishu.example/docx/${slug}`;

// doneBefore：到期日早于这天的节点都算已完成；set：按节点名覆盖状态
const projectSpecs = [
  {
    p: { id: 'P01', code: 'YX20260620001', name: '林里 × 魔兽世界联名', template: 'ip', grade: 'A', launchDate: '2026-10-16', status: '复盘中', team: TEAM_A },
    doneBefore: '2026-11-20',
    set: { 'D30 项目复盘': { status: 'doing' } },
  },
  {
    p: { id: 'P02', code: 'YX20260915001', name: '草莓也要穿毛衣', template: 'launch', grade: 'A', launchDate: '2026-12-03', status: '进行中', team: TEAM_A },
    doneBefore: '2026-11-16',
    set: {
      门店物料画面: { status: 'done', doneAt: '2026-11-12' },
      自媒体内容制作: { status: 'doing', note: '小红书 6 篇已出，抖音短视频还差 2 条' },
    },
  },
  {
    p: { id: 'P03', code: 'YX20261008001', name: '林里鸭生日季', template: 'moment', grade: 'B', launchDate: '2026-12-11', status: '进行中', team: TEAM_B },
    doneBefore: '2026-11-10',
    set: { '主 KV 设计': { status: 'doing' }, '达人 brief 与脚本': { status: 'doing', note: '先出 5 个达人的 brief' } },
  },
  {
    p: { id: 'P04', code: 'YX20260820001', name: '超自然行动组联名 · 开年升职大会', template: 'ip', grade: 'A', launchDate: '2027-01-15', status: '进行中', team: TEAM_A },
    doneBefore: '2026-10-25',
    set: {
      创意提案过会: { status: 'blocked', blockedReason: 'V1 / V2 两稿，等管理层定方向' },
      'IP 方提案确认': { status: 'doing' },
    },
  },
  {
    p: { id: 'P05', code: 'YX20261030001', name: '春见柑 · 爆打春见柑，好运翻一番', template: 'launch', grade: 'S', launchDate: '2027-01-08', status: '进行中', team: TEAM_B },
    doneBefore: '2026-11-20',
    set: {
      创意提案过会: { status: 'done', doneAt: '2026-11-17' },
      周边打样: { status: 'pending', note: '供应链已回样，等确认颜色' },
      达人筛选与报价: { status: 'doing', note: '新年档达人报价普遍涨 20%' },
    },
  },
  {
    p: { id: 'P06', code: 'YX20261102001', name: '芭乐 · 粉自心来', template: 'launch', grade: 'A', launchDate: '2027-02-12', status: '筹备中', team: TEAM_A },
    set: { 目标测算: { status: 'doing', note: '测算台跑中，对标 2026 粉芭乐 × 阿芙' } },
  },
  {
    p: { id: 'P07', code: 'YX20260925001', name: '龙井 × 以闪亮之名', template: 'ip', grade: 'A', launchDate: '2027-03-19', status: '筹备中', team: TEAM_A },
    set: {},
  },
  {
    p: { id: 'P08', code: 'YX20261110001', name: '泰绿 · 泰式 SPA', template: 'launch', grade: 'S', launchDate: '2027-04-16', status: '筹备中', team: TEAM_B },
    set: {},
  },
  {
    p: { id: 'P09', code: 'YX20260601001', name: '林里 × 鹅鸭杀 · 天选 CP', template: 'ip', grade: 'A', launchDate: '2026-08-14', status: '已归档', team: TEAM_A },
    doneBefore: '2099-01-01',
    set: {},
  },
];

function buildProjectsAndNodes() {
  const projects = [];
  const nodes = [];
  for (const spec of projectSpecs) {
    const project = {
      launchDateConfirmed: true,
      ...spec.p,
      ownerId: spec.p.team.策划,
      team: { ...spec.p.team },
      plmCode: '',
      chatId: `oc_mock_${spec.p.id.toLowerCase()}`,
      chatName: `${spec.p.name.split(' · ')[0].replace('林里 × ', '')}项目群`,
      links: {
        方案: DOC(`${spec.p.id}-plan`),
        测算: spec.doneBefore ? DOC(`${spec.p.id}-target`) : '',
        复盘: spec.p.status === '已归档' ? DOC(`${spec.p.id}-review`) : '',
        战报: ['复盘中', '已归档'].includes(spec.p.status) ? DOC(`${spec.p.id}-report`) : '',
      },
    };
    projects.push(project);
    buildNodes(project).forEach((n) => {
      if (spec.doneBefore && n.dueDate < spec.doneBefore) Object.assign(n, { status: 'done', doneAt: n.dueDate });
      if (spec.set[n.name]) Object.assign(n, spec.set[n.name]);
      if (n.name === 'IP 方审稿' && n.status === 'done') n.reviewRound = 3;
      nodes.push(n);
    });
  }
  return { projects, nodes };
}

const collabs = [
  { id: 'C01', projectId: 'P02', nodeName: '周边打样', fromId: 'u01', toDept: '供应链', contact: '供应链 · 马工', isExternal: false, item: '毛衣鸭打样，确认单价和交期', status: '已完成', result: '第二版打样 OK，单价 9.8 元，11/25 前到仓', createdAt: '2026-10-20', filledAt: '2026-10-28', confirmedAt: '2026-10-29' },
  { id: 'C02', projectId: 'P02', nodeName: '法务审核', fromId: 'u03', toDept: '法务', contact: '法务 · Lily', isExternal: false, item: '自媒体文案 12 条 + 达人脚本 3 条送审', status: '处理中', result: '', createdAt: '2026-11-18', filledAt: null, confirmedAt: null },
  { id: 'C03', projectId: 'P02', nodeName: '物料下发门店', fromId: 'u01', toDept: '营运', contact: '营运 · 阿杰', isExternal: false, item: '确认门店物料下发清单和到店时间', status: '待处理', result: '', createdAt: '2026-11-19', filledAt: null, confirmedAt: null },
  { id: 'C04', projectId: 'P04', nodeName: 'IP 方提案确认', fromId: 'u01', toDept: 'IP 方', contact: 'Weizai（对接巨人网络）', isExternal: true, item: '真金鸭隐藏款能否使用游戏内道具形象', status: '处理中', result: '', createdAt: '2026-11-16', filledAt: null, confirmedAt: null },
  { id: 'C05', projectId: 'P05', nodeName: '周边打样', fromId: 'u01', toDept: '供应链', contact: '供应链 · 马工', isExternal: false, item: '羊鸭周边打样', status: '待确认', result: '打样完成，颜色比设计稿偏暗，需确认是否接受', createdAt: '2026-11-10', filledAt: '2026-11-19', confirmedAt: null },
  { id: 'C06', projectId: 'P01', nodeName: 'D30 项目复盘', fromId: 'u01', toDept: '财务', contact: '财务 · 小郑', isExternal: false, item: '核对周边包材实际结算金额', status: '待处理', result: '', createdAt: '2026-11-18', filledAt: null, confirmedAt: null },
];

const A = (id, projectId, type, title, version, status, ownerId, updatedAt) => ({
  id, projectId, type, title, version, status, ownerId, updatedAt, url: DOC(`asset-${id}`),
});

const assets = [
  A('S01', 'P02', 'KV', '草莓毛衣主 KV', 'v3', '定稿', 'u05', '2026-10-30'),
  A('S02', 'P02', 'KV', '草莓毛衣主 KV', 'v2', '作废', 'u05', '2026-10-24'),
  A('S03', 'P02', '门店物料', '门店物料画面包（A4 立卡 / 吧台贴 / 菜单前台卡）', 'v2', '定稿', 'u05', '2026-11-12'),
  A('S04', 'P02', '文案', '达人脚本合集', 'v1', '待审', 'u04', '2026-11-15'),
  A('S18', 'P02', '文案', '小红书笔记 6 篇', 'v1', '待审', 'u03', '2026-11-18'),
  A('S19', 'P05', '方案', '新年档达人清单与报价', 'v2', '待审', 'u08', '2026-11-19'),
  A('S05', 'P02', '文案', '上新推文', 'v1', '草稿', 'u03', '2026-11-19'),
  A('S20', 'P01', '战报', '魔兽联名投放数据复盘', 'v1', '定稿', 'u04', '2026-10-27'),
  A('S06', 'P02', '周边', '毛衣鸭打样图', 'v2', '定稿', 'u01', '2026-10-28'),
  A('S07', 'P02', '方案', '草莓也要穿毛衣 · 整合营销方案', 'v4', '定稿', 'u01', '2026-10-10'),
  A('S08', 'P04', '方案', '内部提报（我在超自然公司当老板）', 'V1', '待审', 'u01', '2026-11-05'),
  A('S09', 'P04', '方案', '策略重构稿（开年升职大会）', 'V2', '待审', 'u01', '2026-11-14'),
  A('S10', 'P01', '战报', '魔兽联名首日战报长图', 'v2', '定稿', 'u03', '2026-10-17'),
  A('S11', 'P01', '周边', '五只联名鸭设计稿', 'v5', '定稿', 'u05', '2026-09-12'),
  A('S12', 'P01', '门店物料', '联名彩盒画面', 'v3', '定稿', 'u05', '2026-09-20'),
  A('S13', 'P03', 'KV', '生日季主 KV', 'v1', '草稿', 'u05', '2026-11-19'),
  A('S14', 'P06', '周边', '粉心鸭温变设计', 'v2', '待审', 'u05', '2026-11-11'),
  A('S15', 'P06', '方案', '芭乐 · 粉自心来 提案', 'v3', '定稿', 'u01', '2026-11-06'),
  A('S16', 'P09', '文案', '鹅鸭杀联名公众号推文', '0814', '定稿', 'u03', '2026-08-13'),
  A('S17', 'P09', '战报', '鹅鸭杀上新首日战报', 'v2', '定稿', 'u03', '2026-08-15'),
];

const W = 10000;
const B = (projectId, category, item, budget, committed, paid, extra = {}) => ({
  id: `${projectId}-${category}-${item}`, projectId, category, item, budget: budget * W, committed: committed * W, paid: paid * W, separateApproval: false, vendor: '', ...extra,
});

const budgetLines = [
  B('P01', 'IP 授权', '魔兽授权金', 30, 0, 30),
  B('P01', '内容制作', 'KV / 彩盒 / 视频', 18, 2, 17),
  B('P01', '达人投放', '游戏区达人', 20, 0, 22),
  B('P01', '门店物料', '物料印制', 12, 0, 11),
  B('P02', '内容制作', 'KV / 拍摄', 15, 8, 4),
  B('P02', '达人投放', '小红书 / 抖音达人', 20, 12, 0),
  B('P02', '媒介投放', '信息流', 10, 0, 0),
  B('P02', '周边包材', '毛衣鸭', 15, 13.5, 0),
  B('P02', '门店物料', '物料印制', 8, 0, 6.5),
  B('P02', '其他', '杂项', 2, 0, 0.5),
  B('P03', '内容制作', '生日季 KV', 10, 4, 0),
  B('P03', '达人投放', '生日季达人', 15, 0, 0),
  B('P03', '门店物料', '物料印制', 5, 0, 2),
  B('P04', 'IP 授权', '授权保底', 40, 20, 0),
  B('P04', '内容制作', '视频 / KV', 25, 0, 0),
  B('P04', '达人投放', '游戏区达人', 20, 0, 0),
  B('P04', '其他', '小程序晋升系统', 15, 0, 0),
  B('P04', '周边包材', '周边 + 包材', 700, 0, 0, { separateApproval: true }),
  B('P05', '内容制作', '代言人拍摄', 60, 55, 5),
  B('P05', '达人投放', '新年达人', 35, 30, 0),
  B('P05', '门店物料', '物料印制', 25, 12, 0),
  B('P06', '内容制作', 'KV / 拍摄', 20, 0, 0),
  B('P06', '周边包材', '粉心鸭', 25, 0, 0),
  B('P06', '达人投放', '情人节达人', 15, 0, 0),
  B('P07', 'IP 授权', '以闪亮之名授权', 30, 0, 0),
  B('P07', '内容制作', '春色特刊 KV', 20, 0, 0),
  B('P07', '达人投放', '女性向达人', 30, 0, 0),
  B('P08', '其他', '明星合作', 120, 0, 0),
  B('P08', '达人投放', '达人 + 信息流', 80, 0, 0),
  B('P08', '内容制作', 'SPA 主题内容', 50, 0, 0),
  B('P09', 'IP 授权', '鹅鸭杀授权', 20, 0, 20),
  B('P09', '内容制作', '内容制作', 15, 0, 14),
  B('P09', '达人投放', '鱼丸丸等', 25, 0, 24),
];

const logs = [
  { at: '2026-11-20 10:12', operatorId: 'u03', source: 'agent', action: '更新节点', projectId: 'P02', target: 'P02 · 自媒体内容制作', detail: '备注：小红书 6 篇已出，抖音短视频还差 2 条' },
  { at: '2026-11-19 16:05', operatorId: 'u08', source: 'web', projectId: 'P05', action: '更新节点', target: 'P05 · 达人筛选与报价', detail: '备注：新年档达人报价普遍涨 20%' },
  { at: '2026-11-19 11:40', operatorId: 'u07', source: 'agent', projectId: 'P03', action: '更新节点', target: 'P03 · 达人 brief 与脚本', detail: '备注：先出 5 个达人的 brief' },
  { at: '2026-11-19 21:00', operatorId: null, source: 'agent', action: '晚间日报', projectId: 'P02', target: 'P02', detail: '已推送到项目群并写回表格' },
  { at: '2026-11-19 17:40', operatorId: 'u01', source: 'web', action: '回填协同', projectId: 'P05', target: 'C05 羊鸭周边打样', detail: '供应链回填结果，等确认' },
  { at: '2026-11-19 15:02', operatorId: 'u01', source: 'web', action: '发起协同', projectId: 'P02', target: 'C03 物料下发清单', detail: '协同方：营运 · 阿杰' },
  { at: '2026-11-18 11:20', operatorId: 'u01', source: 'agent', action: '标记卡点', projectId: 'P04', target: 'P04 · 创意提案过会', detail: 'V1 / V2 两稿，等管理层定方向' },
  { at: '2026-11-17 18:31', operatorId: 'u01', source: 'web', action: '完成节点', projectId: 'P05', target: 'P05 · 创意提案过会', detail: '延期完成 3 天' },
];

const dailySummaries = [
  { projectId: 'P02', date: '2026-11-19', text: '物料画面包 v2 已定稿；达人脚本 3 条已交法务；小红书 6 篇待审，抖音还差 2 条；法务预计周五回。' },
  { projectId: 'P05', date: '2026-11-18', text: '何川在谈新年档达人，报价普遍涨 20%，可能要动一下投放预算。' },
  { projectId: 'P04', date: '2026-11-19', text: '两稿还在等管理层定方向；巨人网络对真金鸭用道具形象还没回复。' },
  { projectId: 'P05', date: '2026-11-19', text: '羊鸭打样到了，颜色偏暗，明天跟设计一起看实物。' },
];

export function createMockData() {
  const { projects, nodes } = buildProjectsAndNodes();
  return {
    meta: { today: MOCK_TODAY, source: 'mock', syncedAt: `${MOCK_TODAY} 09:30`, syncMinutes: 5 },
    people,
    projects,
    nodes,
    collabs: structuredClone(collabs),
    assets: structuredClone(assets),
    budgetLines: structuredClone(budgetLines),
    logs: structuredClone(logs),
    dailySummaries: structuredClone(dailySummaries),
  };
}
