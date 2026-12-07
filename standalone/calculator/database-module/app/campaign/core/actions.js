// 写操作：网页（静态模式）和服务端共用同一套校验和日志规则。
// 接真实数据时，服务端在这些函数前面加「先写飞书多维表格，成功再落库」。
import { NODE_STATUS, TEMPLATES, TEAM_ROLES, buildNodes } from './templates.js';

export class ActionError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function person(data, operatorId) {
  if (!operatorId) throw new ActionError('没有操作人。请先在右上角选择操作人（接飞书免登后自动带出）', 401);
  const p = data.people.find((u) => u.id === operatorId);
  if (!p) throw new ActionError('操作人不在人员表里', 403);
  return p;
}

function log(data, { operatorId, source, action, target, detail, now, projectId }) {
  data.logs.unshift({ at: now, operatorId, source, action, projectId, target, detail });
}

/** 节点负责人、项目负责人、管理层可以改节点 */
export function canEditNode(data, operatorId, node) {
  const op = data.people.find((u) => u.id === operatorId);
  if (!op) return false;
  const project = data.projects.find((p) => p.id === node.projectId);
  return op.role === '管理层' || node.ownerId === op.id || project?.ownerId === op.id;
}

export function setNodeStatus(data, { nodeId, status, note, blockedReason, addReviewRound }, ctx) {
  const op = person(data, ctx.operatorId);
  const node = data.nodes.find((n) => n.id === nodeId);
  if (!node) throw new ActionError('节点不存在', 404);
  if (!canEditNode(data, op.id, node)) throw new ActionError('只有节点负责人、项目负责人或管理层能改这个节点', 403);
  if (status && !NODE_STATUS[status]) throw new ActionError(`未知状态：${status}`);
  if ((status || node.status) === 'blocked' && !String(blockedReason ?? node.blockedReason ?? '').trim()) throw new ActionError('标记卡点要写原因');

  const before = node.status;
  if (status) {
    node.status = status;
    node.doneAt = status === 'done' ? ctx.today : null;
    if (status !== 'blocked') node.blockedReason = '';
  }
  if (blockedReason !== undefined && node.status === 'blocked') node.blockedReason = blockedReason;
  if (note !== undefined) node.note = note;
  if (addReviewRound && node.reviewRound !== null) node.reviewRound += 1;

  const project = data.projects.find((p) => p.id === node.projectId);
  const parts = [];
  if (status && status !== before) parts.push(`${NODE_STATUS[before].label} → ${NODE_STATUS[status].label}`);
  if (addReviewRound) parts.push(`审稿第 ${node.reviewRound} 轮`);
  if (note) parts.push(`备注：${note}`);
  log(data, { ...ctx, projectId: project.id, action: '更新节点', target: `${project.id} · ${node.name}`, detail: parts.join('；') || '无变化' });
  return node;
}

function nextProjectId(data) {
  // P01–P09 曾分配给示例项目，避免旧工具链接指向新项目。
  const max = data.projects.reduce((m, p) => Math.max(m, Number(p.id.slice(1)) || 0), 9);
  return `P${String(max + 1).padStart(2, '0')}`;
}

function nextCode(data, today) {
  const prefix = `YX${today.replaceAll('-', '')}`;
  const n = data.projects.filter((p) => p.code.startsWith(prefix)).length + 1;
  return `${prefix}${String(n).padStart(3, '0')}`;
}

/**
 * 建项目。任何角色都能建（自媒体、投放也会自己发起项目）。
 * 项目组 team = { 策划, 自媒体, 投放, 设计 }，节点按角色派给对应的人；项目负责人默认是策划位。
 * form.team 可以是对象，也可以是表单平铺的 team_策划 / team_自媒体 …
 */
export function createProject(data, form, ctx) {
  const op = person(data, ctx.operatorId);
  if (op.role === '管理层' && !form.ownerId && !form.team && !form.team_策划) throw new ActionError('请指定项目负责人');
  const name = String(form.name || '').trim();
  if (!name) throw new ActionError('项目名称不能为空');
  if (!TEMPLATES[form.template]) throw new ActionError('请选择节点模板');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.launchDate || '')) throw new ActionError('请填上线日期');

  const team = {};
  for (const role of TEAM_ROLES) {
    const id = (form.team && form.team[role]) || form[`team_${role}`] || '';
    if (!id) continue;
    if (!data.people.some((u) => u.id === id)) throw new ActionError(`项目组里的${role}不存在`);
    team[role] = id;
  }
  const ownerId = form.ownerId || team.策划 || op.id;
  const owner = data.people.find((u) => u.id === ownerId);
  if (!owner) throw new ActionError('负责人不存在');

  // 沿用测算台等工具里已有的项目 ID，四个工具才能对上同一个项目
  let id = nextProjectId(data);
  if (form.id !== undefined && form.id !== '') {
    if (typeof form.id !== 'string' || form.id.length > 100 || /[\s<>"']/.test(form.id)) throw new ActionError('项目 ID 格式不对');
    if (data.projects.some((p) => p.id === form.id)) throw new ActionError('这个项目已经在项目管理里了', 409);
    id = form.id;
  }
  const project = {
    id,
    code: nextCode(data, ctx.today),
    name,
    template: form.template,
    grade: form.grade || 'A',
    launchDate: form.launchDate,
    status: '筹备中',
    ownerId: owner.id,
    team,
    plmCode: '',
    chatId: '',
    chatName: '',
    links: { 方案: '', 测算: '', 复盘: '', 战报: '' },
  };
  data.projects.unshift(project);
  data.nodes.push(...buildNodes(project));
  const budget = Number(form.budgetWan) * 10000;
  if (budget > 0) {
    data.budgetLines.push({ id: `${project.id}-未分配`, projectId: project.id, category: '未分配', item: '总预算（待拆科目）', budget, committed: 0, paid: 0, separateApproval: false, vendor: '' });
  }
  log(data, { ...ctx, projectId: project.id, action: '创建项目', target: `${project.id} · ${name}`, detail: `模板：${TEMPLATES[form.template].label}，上线 ${form.launchDate}` });
  return project;
}

// 协同：待处理 → 处理中 → 待确认（协同方回填）→ 已完成（发起人确认）
const COLLAB_FLOW = {
  start: { from: '待处理', to: '处理中', label: '开始处理' },
  fill: { from: '处理中', to: '待确认', label: '回填结果' },
  confirm: { from: '待确认', to: '已完成', label: '确认完成' },
  reject: { from: '待确认', to: '处理中', label: '退回重做' },
};

export function advanceCollab(data, { collabId, action, result }, ctx) {
  const op = person(data, ctx.operatorId);
  const c = data.collabs.find((x) => x.id === collabId);
  if (!c) throw new ActionError('协同单不存在', 404);
  const step = COLLAB_FLOW[action];
  if (!step) throw new ActionError(`未知动作：${action}`);
  if (c.status !== step.from) throw new ActionError(`当前状态是「${c.status}」，不能「${step.label}」`);
  if (['confirm', 'reject'].includes(action) && c.fromId !== op.id && op.role !== '管理层') {
    throw new ActionError('只有发起人能确认或退回', 403);
  }
  if (action === 'fill') {
    if (!String(result || '').trim()) throw new ActionError('回填要写协同结果');
    c.result = result.trim();
    c.filledAt = ctx.today;
  }
  if (action === 'confirm') c.confirmedAt = ctx.today;
  c.status = step.to;
  log(data, { ...ctx, projectId: c.projectId, action: step.label, target: `${c.id} ${c.item}`, detail: action === 'fill' ? c.result : `${step.from} → ${step.to}` });
  return c;
}
