// 节点模板：网页和服务端共用。offset 是相对上线日 T 的天数（默认值，建项目时可改）。

export const STAGES = ['立项', '创意提案', '内容生产', '审核上线', '传播投放', '复盘归档'];

// 品牌营销部的角色。项目组 = 每个角色派一个人；节点按角色自动派给项目组里对应的人。
export const ROLES = ['策划', '自媒体', '投放', '设计', '管理层'];
export const TEAM_ROLES = ['策划', '自媒体', '投放', '设计'];
export const ROLE_DESC = {
  策划: '项目统筹、创意、周边、门店落地',
  自媒体: '官方账号内容：小红书 / 抖音 / 公众号 / 视频号，前宣、推文、战报',
  投放: '达人种草、信息流、媒介排期和投放数据',
  设计: 'KV、门店物料、周边画面',
  管理层: '看全局、拍板',
};

export const NODE_STATUS = {
  todo: { label: '未开始', tone: 'gray' },
  doing: { label: '进行中', tone: 'blue' },
  pending: { label: '待确认', tone: 'amber' },
  blocked: { label: '卡点', tone: 'red' },
  done: { label: '已完成', tone: 'green' },
};

const LAUNCH = [
  { stage: '立项', name: '目标测算', role: '策划', offset: -75 },
  { stage: '立项', name: 'Brief 与立项会', role: '策划', offset: -70 },
  { stage: '创意提案', name: '创意提案过会', role: '策划', offset: -55 },
  { stage: '创意提案', name: '自媒体传播规划', role: '自媒体', offset: -50 },
  { stage: '创意提案', name: '投放规划与预算', role: '投放', offset: -50 },
  { stage: '内容生产', name: '周边打样', role: '策划', offset: -40, collab: '供应链' },
  { stage: '内容生产', name: '主 KV 设计', role: '设计', offset: -35 },
  { stage: '内容生产', name: '达人筛选与报价', role: '投放', offset: -30 },
  { stage: '内容生产', name: '门店物料画面', role: '设计', offset: -25 },
  { stage: '内容生产', name: '达人 brief 与脚本', role: '投放', offset: -18 },
  { stage: '内容生产', name: '自媒体内容制作', role: '自媒体', offset: -15 },
  { stage: '审核上线', name: '法务审核', role: '自媒体', offset: -12, collab: '法务' },
  { stage: '审核上线', name: '物料下发门店', role: '策划', offset: -10, collab: '营运' },
  { stage: '审核上线', name: '门店宣讲', role: '策划', offset: -7, collab: '营运' },
  { stage: '审核上线', name: '上线', role: '策划', offset: 0 },
  { stage: '传播投放', name: '前宣发布', role: '自媒体', offset: -3 },
  { stage: '传播投放', name: '首日战报', role: '自媒体', offset: 1 },
  { stage: '传播投放', name: '达人发布 / 信息流投放', role: '投放', offset: 3 },
  { stage: '复盘归档', name: '自媒体数据复盘', role: '自媒体', offset: 10 },
  { stage: '复盘归档', name: '投放数据复盘', role: '投放', offset: 10 },
  { stage: '复盘归档', name: 'D30 项目复盘', role: '策划', offset: 35 },
];

const IP_EXTRA = [
  { stage: '创意提案', name: 'IP 方提案确认', role: '策划', offset: -50, collab: 'IP 方' },
  { stage: '创意提案', name: '联名合同签署', role: '策划', offset: -45, collab: '法务' },
  { stage: '审核上线', name: 'IP 方审稿', role: '设计', offset: -18, collab: 'IP 方', review: true },
];

const IP = [
  ...LAUNCH.map((n) => (n.stage === '立项' ? { ...n, offset: n.offset - 15 } : n)),
  ...IP_EXTRA,
];

const MOMENT = [
  { stage: '立项', name: 'Brief 与立项会', role: '策划', offset: -45 },
  { stage: '创意提案', name: '创意提案过会', role: '策划', offset: -35 },
  { stage: '内容生产', name: '主 KV 设计', role: '设计', offset: -20 },
  { stage: '内容生产', name: '达人 brief 与脚本', role: '投放', offset: -12 },
  { stage: '内容生产', name: '自媒体内容制作', role: '自媒体', offset: -10 },
  { stage: '审核上线', name: '法务审核', role: '自媒体', offset: -7, collab: '法务' },
  { stage: '审核上线', name: '物料下发门店', role: '策划', offset: -5, collab: '营运' },
  { stage: '审核上线', name: '上线', role: '策划', offset: 0 },
  { stage: '传播投放', name: '首日战报', role: '自媒体', offset: 1 },
  { stage: '传播投放', name: '达人发布 / 信息流投放', role: '投放', offset: 3 },
  { stage: '复盘归档', name: '项目复盘', role: '策划', offset: 14 },
];

export const TEMPLATES = {
  launch: { label: '新品上市', nodes: LAUNCH },
  ip: { label: 'IP 联名', nodes: IP },
  moment: { label: '节点营销', nodes: MOMENT },
};

/** 按阶段顺序、再按到期日排序 */
export function sortedTemplateNodes(templateKey) {
  const t = TEMPLATES[templateKey];
  if (!t) throw new Error(`未知模板：${templateKey}`);
  return [...t.nodes].sort(
    (a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || a.offset - b.offset,
  );
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 按模板生成节点：负责人按角色取项目组（project.team）里的人，没配就落到项目负责人 */
export function buildNodes(project) {
  const team = project.team || {};
  return sortedTemplateNodes(project.template).map((n, i) => ({
    id: `${project.id}-N${String(i + 1).padStart(2, '0')}`,
    projectId: project.id,
    stage: n.stage,
    name: n.name,
    role: n.role,
    ownerId: team[n.role] || project.ownerId,
    dueDate: addDays(project.launchDate, n.offset),
    status: 'todo',
    doneAt: null,
    note: '',
    blockedReason: '',
    collabDept: n.collab || '',
    reviewRound: n.review ? 0 : null,
  }));
}
