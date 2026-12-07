// 跨工具桥接：项目管理里的项目，就是测算台、宣讲台、文案台里的同一个项目。
// 约定只有一条：四个工具用同一个项目 ID。项目管理是主档（节点、项目组、预算、素材），
// 其他工具各自保存自己的内容，按这个 ID 对上。这里只放纯函数，方便测试。

export const CALCULATOR_STORE_KEY = 'linlee-projects-v3';
export const COPYDESK_DRAFT_PREFIX = 'linleework-copydesk-preview-v1:';

/** 节点 → 去哪个工具做 */
export const NODE_TOOL = {
  目标测算: 'calculator',
  门店宣讲: 'briefing',
  自媒体内容制作: 'copydesk',
};

export const TOOL_LABEL = { calculator: '测算台', briefing: '宣讲台', copydesk: '文案台' };

/** 项目等级 → 测算台级别（测算台只有 S / A / B / 未分级） */
export function calculatorLevel(grade) {
  const g = String(grade || '');
  if (g.startsWith('S')) return 'S';
  if (g === 'A' || g === 'B') return g;
  return '未分级';
}

/** 节点模板 → 测算台类型 */
export function calculatorTag(template) {
  return template === 'ip' ? 'IP联名' : '纯产品';
}

/** 测算台级别 + 类型 → 项目管理的等级和模板（从测算台带项目进来时用） */
export function fromCalculator(target = {}) {
  return {
    grade: ['S', 'A', 'B'].includes(target.level) ? target.level : 'A',
    template: target.tag === 'IP联名' || target.tag === '跨界联名' ? 'ip' : 'launch',
  };
}

const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 100 && !/[\s<>"']/.test(id);

/** 发给各个工具的项目信息：只有 ID、名称、上线日、级别、类型，不带业务数据 */
export function toolProject(project) {
  return {
    id: project.id,
    name: String(project.name || '').slice(0, 80),
    launch: /^\d{4}-\d{2}-\d{2}$/.test(project.launchDate || '') ? project.launchDate : '',
    level: calculatorLevel(project.grade),
    tag: calculatorTag(project.template),
  };
}

export function validToolProject(p) {
  return !!p && validId(p.id) && typeof p.name === 'string' && p.name.length <= 200
    && typeof p.launch === 'string' && p.launch.length <= 20
    && (p.level === undefined || typeof p.level === 'string') && (p.tag === undefined || typeof p.tag === 'string');
}

/** 读测算台的项目表（localStorage 原文）。读不了就当没有，不报错。 */
export function readCalculatorProjects(raw) {
  try {
    const data = JSON.parse(raw || 'null');
    if (data?.format !== 'linlee-projects' || !Array.isArray(data.projects)) return [];
    return data.projects.filter((p) => validId(p?.id)).map((p) => {
      const t = p.target || {};
      return {
        id: p.id,
        name: String(t.name || p.name || '未命名').slice(0, 200),
        level: t.level || '',
        tag: t.tag || '',
        launch: typeof t.launch === 'string' ? t.launch.slice(0, 10) : '',
        days: Number(t.N) || null,
        submitted: Number.isFinite(t.submitted) && t.submitted > 0 ? t.submitted : null,
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
      };
    });
  } catch {
    return [];
  }
}

/** 文案台草稿（localStorage 原文）→ 选定了几格。 */
export function readCopydeskDraft(raw) {
  try {
    const d = JSON.parse(raw || 'null');
    if (!d || !Array.isArray(d.rows)) return null;
    let fields = 0;
    let chosen = 0;
    for (const r of d.rows) {
      const list = [...(r.fields || []), ...((r.ducks || []).map((x) => x.prof).filter(Boolean))];
      for (const f of list) {
        fields += 1;
        if ((f.cands || []).some((c) => c.st === 's')) chosen += 1;
      }
    }
    return { fields, chosen };
  } catch {
    return null;
  }
}

export const copydeskKey = (projectId) => `${COPYDESK_DRAFT_PREFIX}${encodeURIComponent(`project:${projectId}`)}`;

/** 宣讲台记录（IndexedDB 里的一条）→ 状态 */
export function briefingStatus(record) {
  if (!record) return null;
  return { pages: Array.isArray(record.pages) ? record.pages.length : 0, generatedAt: record.generatedAt || '', updatedAt: record.updatedAt || '' };
}
