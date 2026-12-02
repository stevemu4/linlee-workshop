// 写操作：网页（静态模式）和服务端共用同一套校验和日志规则。
// 接真实数据时，服务端在这些函数前面加「先写飞书多维表格，成功再落库」。
import { NODE_STATUS, TEMPLATES, TEAM_ROLES, addDays, buildNodes } from './templates.js';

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

// The grant belongs to this authenticated request's snapshot, never to the stored board.
const editGrants = new WeakMap();
export function attachProjectEditGrant(data, person, expiresAt) {
  if (person && Number.isSafeInteger(expiresAt) && expiresAt > Date.now()) {
    editGrants.set(data, { person, expiresAt });
  } else {
    editGrants.delete(data);
  }
}

function hasProjectEditGrant(data, person) {
  const grant = editGrants.get(data);
  return grant?.person === person && grant.expiresAt > Date.now();
}

/** 节点负责人、项目负责人、管理层可以改节点；本机项目只有自己，全部可改 */
export function canEditNode(data, operatorId, node) {
  const op = data.people.find((u) => u.id === operatorId);
  if (!op) return false;
  if (data.meta?.source === 'local' || hasProjectEditGrant(data, op.id)) return true;
  const project = data.projects.find((p) => p.id === node.projectId);
  return op.role === '管理层' || node.ownerId === op.id || project?.ownerId === op.id;
}

/** 项目信息、项目组、预算：项目组成员、项目负责人、管理层可改 */
export function canEditProject(data, operatorId, project) {
  const op = data.people.find((u) => u.id === operatorId);
  if (!op || !project) return false;
  if (data.meta?.source === 'local' || hasProjectEditGrant(data, op.id)) return true;
  return op.role === '管理层' || project.ownerId === op.id || Object.values(project.team || {}).includes(op.id);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export const PROJECT_STATUS = ['筹备中', '进行中', '复盘中', '已归档'];
export const GRADES = ['S+', 'S', 'A', 'B'];
export const LINK_KEYS = ['方案', '测算', '复盘', '战报'];
const text = (v, max, label) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new ActionError(`${label}太长了`);
  return s;
};
const url = (v, label) => {
  const s = String(v ?? '').trim();
  if (s && !/^https?:\/\/\S+$/i.test(s)) throw new ActionError(`${label}链接要以 http:// 或 https:// 开头`);
  if (s.length > 2000) throw new ActionError(`${label}链接太长了`);
  return s;
};

/**
 * 改项目信息。字段都可选，平铺传：name / grade / status / launchDate / shiftNodes / chatName / team_策划 … / link_方案 …
 * 改上线日：shiftNodes=true 时没完成的节点一起平移；「上线」节点总是对齐新上线日。
 * 改项目组：没完成、原来派给这个角色的节点跟着换人。
 */
export function updateProject(data, payload, ctx) {
  const op = person(data, ctx.operatorId);
  const p = data.projects.find((x) => x.id === payload.projectId);
  if (!p) throw new ActionError('项目不存在', 404);
  if (!canEditProject(data, op.id, p)) throw new ActionError('只有项目组成员、项目负责人或管理层能改项目', 403);
  const changes = [];
  const nodes = data.nodes.filter((n) => n.projectId === p.id);

  if (payload.name !== undefined) {
    const name = text(payload.name, 80, '项目名称');
    if (!name) throw new ActionError('项目名称不能为空');
    if (name !== p.name) { changes.push(`名称 ${p.name} → ${name}`); p.name = name; }
  }
  if (payload.grade !== undefined && payload.grade !== p.grade) {
    if (!GRADES.includes(payload.grade)) throw new ActionError('等级不对');
    changes.push(`等级 ${p.grade} → ${payload.grade}`); p.grade = payload.grade;
  }
  if (payload.status !== undefined && payload.status !== p.status) {
    if (!PROJECT_STATUS.includes(payload.status)) throw new ActionError('项目状态不对');
    changes.push(`状态 ${p.status} → ${payload.status}`); p.status = payload.status;
  }
  if (payload.chatName !== undefined) {
    const chat = text(payload.chatName, 80, '飞书群名');
    if (chat !== (p.chatName || '')) { changes.push(`飞书群 ${chat || '清空'}`); p.chatName = chat; }
  }
  const firstSchedule = !p.launchDate && Boolean(payload.launchDate) && !nodes.length;
  if (payload.launchDate !== undefined && payload.launchDate !== p.launchDate) {
    if (!validDate(payload.launchDate)) throw new ActionError('上线日期格式不对');
    const delta = Math.round((new Date(`${payload.launchDate}T00:00:00`) - new Date(`${p.launchDate}T00:00:00`)) / 86400000);
    for (const n of nodes) {
      if (n.status === 'done') continue;
      if ((n.templateName || n.name) === '上线') n.dueDate = payload.launchDate;
      else if (payload.shiftNodes === true) n.dueDate = addDays(n.dueDate, delta);
    }
    changes.push(`上线 ${p.launchDate} → ${payload.launchDate}${payload.shiftNodes === true ? `，未完成节点平移 ${delta > 0 ? '+' : ''}${delta} 天` : ''}`);
    p.launchDate = payload.launchDate;
    p.launchDateConfirmed = true;
  }

  if (payload.confirmLaunch === true && p.launchDate && !p.launchDateConfirmed) {
    p.launchDateConfirmed = true;
    changes.push('确认上线日 ' + p.launchDate);
  }

  const oldTeam = { ...(p.team || {}) };
  const oldOwner = p.ownerId;
  let teamChanged = false;
  const team = { ...oldTeam };
  for (const role of TEAM_ROLES) {
    const k = `team_${role}`;
    if (payload[k] === undefined) continue;
    const id = String(payload[k] || '');
    if (id && !data.people.some((u) => u.id === id)) throw new ActionError(`项目组里的${role}不存在`);
    if ((oldTeam[role] || '') === id) continue;
    if (id) team[role] = id; else delete team[role];
    teamChanged = true;
  }
  if (teamChanged) {
    p.team = team;
    p.ownerId = team.策划 || oldOwner;
    for (const n of nodes) {
      if (n.status === 'done') continue;
      const before = oldTeam[n.role] || oldOwner;
      const after = team[n.role] || p.ownerId;
      if (n.ownerId === before && after !== before) n.ownerId = after;
    }
    const nm = (id) => data.people.find((u) => u.id === id)?.name || '空';
    changes.push(...TEAM_ROLES.filter((r) => (oldTeam[r] || '') !== (team[r] || '')).map((r) => `${r} ${nm(oldTeam[r])} → ${nm(team[r])}`));
  }

  const links = { ...Object.fromEntries(LINK_KEYS.map((k) => [k, ''])), ...(p.links || {}) };
  for (const k of LINK_KEYS) {
    const v = payload[`link_${k}`];
    if (v === undefined) continue;
    const u = url(v, k);
    if (u !== links[k]) { links[k] = u; changes.push(`${k}链接${u ? '更新' : '清空'}`); }
  }
  p.links = links;

  if (firstSchedule) data.nodes.push(...buildNodes(p));
  if (changes.length) log(data, { ...ctx, projectId: p.id, action: '修改项目', target: `${p.id} · ${p.name}`, detail: changes.join('；') });
  return p;
}

/** 改节点的到期日、负责人、名称 */
export function updateNode(data, payload, ctx) {
  const op = person(data, ctx.operatorId);
  const node = data.nodes.find((n) => n.id === payload.nodeId);
  if (!node) throw new ActionError('节点不存在', 404);
  if (!canEditNode(data, op.id, node)) throw new ActionError('只有节点负责人、项目负责人或管理层能改这个节点', 403);
  const changes = [];
  if (payload.dueDate !== undefined && payload.dueDate !== node.dueDate) {
    if (!validDate(payload.dueDate)) throw new ActionError('到期日格式不对');
    changes.push(`到期 ${node.dueDate} → ${payload.dueDate}`); node.dueDate = payload.dueDate;
  }
  if (payload.ownerId !== undefined && payload.ownerId !== node.ownerId) {
    const who = data.people.find((u) => u.id === payload.ownerId);
    if (!who) throw new ActionError('负责人不存在');
    changes.push(`负责人 → ${who.name}`); node.ownerId = who.id;
  }
  if (payload.name !== undefined) {
    const name = text(payload.name, 60, '节点名称');
    if (!name) throw new ActionError('节点名称不能为空');
    if (name !== node.name) { changes.push(`改名 ${node.name} → ${name}`); node.templateName ??= node.name; node.name = name; }
  }
  const project = data.projects.find((p) => p.id === node.projectId);
  if (changes.length) node.scheduleConfirmed = true;
  if (changes.length) log(data, { ...ctx, projectId: project.id, action: '修改节点', target: `${project.id} · ${node.name}`, detail: changes.join('；') });
  return node;
}

/** 预算明细：新增 / 修改 / 删除一行。金额单位：元 */
export function saveBudgetLine(data, payload, ctx) {
  const op = person(data, ctx.operatorId);
  const p = data.projects.find((x) => x.id === payload.projectId);
  if (!p) throw new ActionError('项目不存在', 404);
  if (!canEditProject(data, op.id, p)) throw new ActionError('只有项目组成员、项目负责人或管理层能改预算', 403);
  const existing = payload.lineId ? data.budgetLines.find((l) => l.id === payload.lineId && l.projectId === p.id) : null;
  if (payload.lineId && !existing) throw new ActionError('这行预算不存在', 404);
  if (payload.remove === true) {
    if (!existing) throw new ActionError('这行预算不存在', 404);
    data.budgetLines.splice(data.budgetLines.indexOf(existing), 1);
    log(data, { ...ctx, projectId: p.id, action: '删除预算', target: `${p.id} · ${existing.category}`, detail: existing.item });
    return { id: existing.id, projectId: p.id, removed: true };
  }
  const money = (v, label) => {
    const n = Number(v ?? 0);
    if (!Number.isFinite(n) || n < 0 || n > 1e10) throw new ActionError(`${label}要填 0 或正数`);
    return Math.round(n);
  };
  const line = {
    category: text(payload.category, 30, '科目') || '未分配',
    item: text(payload.item, 80, '事项'),
    budget: money(payload.budget, '预算'),
    committed: money(payload.committed, '已承诺'),
    paid: money(payload.paid, '已付'),
    separateApproval: payload.separateApproval === true,
    vendor: text(payload.vendor, 60, '供应商'),
  };
  if (existing) {
    Object.assign(existing, line);
    log(data, { ...ctx, projectId: p.id, action: '修改预算', target: `${p.id} · ${line.category}`, detail: `${line.item} 预算 ${line.budget} / 已承诺 ${line.committed} / 已付 ${line.paid}` });
    return existing;
  }
  const max = data.budgetLines.filter((l) => l.projectId === p.id).reduce((m, l) => Math.max(m, Number(/-B(\d+)$/.exec(l.id)?.[1]) || 0), 0);
  const row = { id: `${p.id}-B${String(max + 1).padStart(2, '0')}`, projectId: p.id, ...line };
  data.budgetLines.push(row);
  log(data, { ...ctx, projectId: p.id, action: '新增预算', target: `${p.id} · ${line.category}`, detail: `${line.item} 预算 ${line.budget}` });
  return row;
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
  if (form.launchDate && !validDate(form.launchDate)) throw new ActionError('上线日期格式不对');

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
    launchDate: form.launchDate || '',
    launchDateConfirmed: Boolean(form.launchDate) && form.launchDateSource === 'manual',
    createdAt: ctx.today,
    status: '筹备中',
    ownerId: owner.id,
    team,
    plmCode: '',
    chatId: '',
    chatName: '',
    links: { 方案: '', 测算: '', 复盘: '', 战报: '' },
  };
  data.projects.unshift(project);
  if (project.launchDate) data.nodes.push(...buildNodes(project));
  const budget = Number(form.budgetWan) * 10000;
  if (budget > 0) {
    data.budgetLines.push({ id: `${project.id}-未分配`, projectId: project.id, category: '未分配', item: '总预算（待拆科目）', budget, committed: 0, paid: 0, separateApproval: false, vendor: '' });
  }
  log(data, { ...ctx, projectId: project.id, action: '创建项目', target: `${project.id} · ${name}`, detail: `模板：${TEMPLATES[form.template].label}；${project.launchDate ? '上线 ' + project.launchDate : '上线日待定'}` });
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
