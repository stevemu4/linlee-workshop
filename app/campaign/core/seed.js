// 预置项目：2026 已上线的项目（归档 / 复盘）+ 12 月草莓 + 2027 H1。
// 全部用正式写操作生成，节点倒排、完成日期、日志都和手动建出来的一样。
// 标了「待确认」的字段是按已知信息推的，载入后在项目里改。
import { createProject, setNodeStatus, saveBudgetLine, updateProject } from './actions.js';
import { loadCampaignData } from './local-data.js';

const W = 'u01'; // Weizai · 策划
const TEAM = { team_策划: W, team_自媒体: 'u03', team_投放: 'u04', team_设计: 'u05' };

// id 用 device- + 36 位格式：本机载入后也能直接「上传共享」
const id = (n) => `device-2027a000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/**
 * overrides：节点名 → { status, note, blockedReason }
 * notes：节点名 → 备注（只写备注不改状态）
 */
export const SEED_PROJECTS = [
  // ---------- 2026 已上线 ----------
  { n: 1, name: '粉芭乐 × 阿芙', template: 'ip', grade: 'A', launchDate: '2026-02-27', createdAt: '2025-11-20', status: '已归档' },
  { n: 2, name: '抹茶芭乐冰 × 永劫无间 × 守望先锋', template: 'ip', grade: 'A', launchDate: '2026-03-12', createdAt: '2025-12-01', status: '已归档' },
  { n: 3, name: '仙人掌', template: 'launch', grade: 'A', launchDate: '2026-04-01', createdAt: '2026-01-05', status: '已归档' },
  { n: 4, name: '龙井系列', template: 'launch', grade: 'S', launchDate: '2026-04-16', createdAt: '2026-01-20', status: '已归档' },
  { n: 5, name: '招牌升级 & 代言人', template: 'launch', grade: 'S+', launchDate: '2026-05-18', createdAt: '2026-02-10', status: '已归档' },
  { n: 6, name: '六一 · 一起 Biu 走烦恼', template: 'moment', grade: 'B', launchDate: '2026-06-01', createdAt: '2026-04-10', status: '已归档' },
  { n: 7, name: '黄皮', template: 'launch', grade: 'A', launchDate: '2026-06-17', createdAt: '2026-03-20', status: '已归档' },
  { n: 8, name: '桃桃系列 × 鹅鸭杀', template: 'ip', grade: 'A', launchDate: '2026-08-14', createdAt: '2026-05-10', status: '已归档',
    notes: { 创意提案过会: '主题「天选CP，我们意念合一」，好鹅面 / 坏鸭面；周边：双面鹅生鸭、一键换真心·联名键帽、冻了真心·联名冷变杯、鹅里鸭气·联名卡套' } },
  { n: 9, name: '石榴冰柠茶 × 魔兽世界', template: 'ip', grade: 'A', launchDate: '2026-10-16', createdAt: '2026-06-25', status: '已归档',
    notes: { 创意提案过会: '双轨叙事：鸭走阵营线、茶走状态线；五只联名鸭：萨尔、希尔瓦娜斯、吉安娜、阿尔萨斯、伊利丹' } },
  { n: 10, name: '橙子 × DNF', template: 'ip', grade: 'A', launchDate: '2026-11-05', createdAt: '2026-07-20', status: '复盘中', budgetWan: 50,
    notes: { 创意提案过会: '主题「打得越狠，爆得越香」，产品卖点：爆香' } },

  // ---------- 2026 年 12 月 ----------
  { n: 11, name: '草莓 · 草莓也要穿毛衣', template: 'launch', grade: 'A', launchDate: '2026-12-04', createdAt: '2026-09-10', status: '进行中', budgetWan: 70,
    confirm: ['上线日（12 月初第一波）'],
    notes: {
      创意提案过会: '两波共用一件毛衣：第一波给草莓穿新衣（12 月初草莓海底椰 / 草莓椰乳茶），第二波林里鸭生日（12/11）给杯子穿新衣（12 月中鲜草莓柠檬茶）；不做联名，毛绒周边便宜实用',
    },
    overrides: {
      周边打样: { status: 'blocked', blockedReason: '毛绒周边等供应链第二版打样' },
      法务审核: { status: 'doing', note: '自媒体文案已提交' },
      物料下发门店: { status: 'doing' },
    } },

  // ---------- 2027 H1 ----------
  { n: 12, name: '春见柑 × 超自然行动组', template: 'ip', grade: 'S', launchDate: '2027-01-15', createdAt: '2026-08-20', status: '筹备中',
    budget: [{ category: '自媒体', item: '内容传播', budget: 1000000 }, { category: '周边', item: '周边包材', budget: 7000000, separateApproval: true }],
    confirm: ['等级', '上线日'],
    notes: { 创意提案过会: 'V2「2027 开年升职大会」：开年先升职，轮到我当老板；真金鸭做「老板奖金」；1 月节点另有「爆打春见柑，好运翻一番」羊鸭 + 代言人' },
    overrides: {
      'IP 方提案确认': { status: 'pending', note: '巨人网络在看 V2 策略重构稿' },
      自媒体传播规划: { status: 'doing' },
      投放规划与预算: { status: 'doing' },
    } },
  { n: 13, name: '芭乐 · 粉自心来', template: 'launch', grade: 'A', launchDate: '2027-02-12', createdAt: '2026-09-15', status: '筹备中',
    confirm: ['等级', '预算'],
    notes: { 创意提案过会: '不做联名，回归产品：芭乐粉心；周边粉心鸭（温变，胸口心形变粉）' },
    overrides: { 目标测算: { status: 'doing', note: '两款测算：芭乐柠茶 + 芭乐果茶，对标 26 年粉芭乐 × 阿芙' } } },
  { n: 14, name: '龙井 × 以闪亮之名', template: 'ip', grade: 'A', launchDate: '2027-03-19', createdAt: '2026-09-20', status: '筹备中',
    confirm: ['等级', '预算'],
    notes: { 创意提案过会: '「一口春色」方向：这一口春色，调的刚好；主 KV 春色特刊杂志封面；周边联名春装鸭，杯套附春装皮肤 CDK' } },
  { n: 15, name: '泰绿 × 夜幕之下', template: 'ip', grade: 'S', launchDate: '2027-04-16', createdAt: '2026-10-10', status: '筹备中',
    budget: [{ category: '未分配', item: '营销总预算（待拆科目）', budget: 2500000 }],
    confirm: ['等级', '上线日（4 月）'],
    notes: {
      目标测算: '考核期 90 天，门店 2100 家，两个 SKU：泰绿 + 果柠',
      创意提案过会: '节奏：明星打声量 → 联名 → 回归产品（泰式 SPA）；联名「信息素」方向，借香茅卖点；IP 不收授权费，一日店长等线下活动置换',
    } },
  { n: 16, name: '青柑普洱 × 火影忍者', template: 'ip', grade: 'A', launchDate: '2027-06-18', createdAt: '2026-09-30', status: '筹备中',
    confirm: ['等级', '上线日（6 月）', '预算'],
    notes: { 创意提案过会: '主题「不要小瞧我们之间的羁绊"鸭"！」' } },
];

/** 生成一份预置看板，仅载入清单明确列出的状态和备注。返回 { data, history }（history 供本机项目上传共享时回放） */
export function buildSeedBoard(today, people) {
  const data = loadCampaignData({ getItem: () => null }, '');
  if (people) data.people = structuredClone(people);
  data.meta.today = today;
  const history = {};
  const run = (pid, op, fn, payload, day) => {
    const now = `${day} 10:00:00`;
    const result = fn(data, payload, { operatorId: W, source: 'local', today: day, now });
    (history[pid] ??= []).push({ op, payload, now });
    return result;
  };
  for (const s of SEED_PROJECTS) {
    const pid = id(s.n);
    const form = { id: pid, name: s.name, template: s.template, grade: s.grade, launchDate: s.launchDate, launchDateSource: s.confirm?.some(field => field.startsWith('上线日')) ? 'prefill' : 'manual', ...TEAM, ...(s.budgetWan ? { budgetWan: String(s.budgetWan) } : {}) };
    run(pid, 'createProject', createProject, form, s.createdAt);
    for (const line of s.budget || []) run(pid, 'saveBudgetLine', saveBudgetLine, { projectId: pid, ...line }, s.createdAt);
    const nodes = data.nodes.filter((n) => n.projectId === pid).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    for (const n of nodes) {
      const o = s.overrides?.[n.name];
      const note = s.notes?.[n.name];
      if (o || note) {
        run(pid, 'setNodeStatus', setNodeStatus, { nodeId: n.id, ...(note ? { note } : {}), ...o }, today);
      }
    }
    if (s.status !== '筹备中') run(pid, 'updateProject', updateProject, { projectId: pid, status: s.status }, today);
  }
  data.logs.sort((a, b) => b.at.localeCompare(a.at));
  return { data, history };
}

/** 还要人工确认的字段，载入后提示用 */
export const SEED_TODO = SEED_PROJECTS.filter((s) => s.confirm?.length).map((s) => `${s.name}：${s.confirm.join('、')}`);
