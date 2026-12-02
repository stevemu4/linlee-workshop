import { createHash } from 'node:crypto';
import { modelFetch } from './https-fetch.mjs';
import { trackModelFetch } from './model-usage.mjs';
import { COPY_ANGLES, PLAN_PROMPT, writePrompt, REVIEW_PROMPT, REVIEW_RULES } from './copydesk-prompts.mjs';

// 文案台模型服务：plan（读方案抽要点）/ write（按格子写候选）/ review（模型复核已选文案）。
// 模板结构、字数范围、去重、方向覆盖都由程序决定；模型输出一律先校验再返回。

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export class CopyError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

const ROW_TYPES = ['kv_campaign', 'kv_product', 'duck_series', 'ducks', 'duck_box', 'merch_named', 'merch_plain', 'skin', 'sleeve', 'custom'];
const MERCH_TYPES = ['merch_named', 'merch_plain', 'skin', 'sleeve'];
const KEY_RE = /^k[a-zA-Z0-9]{1,64}$/;

/* ---------- 字符串清洗 ---------- */
const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const list = (v, maxItems, maxLen) => (Array.isArray(v) ? v : []).map(x => str(x, maxLen)).filter(Boolean).slice(0, maxItems);

/* ---------- 格子规格：前端只传行类型和字段名，范围和写法由服务端决定 ---------- */
export function fieldSpec(rowType, label = '') {
  const L = String(label || '');
  switch (rowType) {
    case 'kv_campaign': return { limit: [0, 12], rule: '联名项目写双方关系或情绪钩子；非联名写产品向营销概念。要能当 KV 主标题。' };
    case 'kv_product': return L === '修饰文案'
      ? { limit: [0, 18], rule: '交代产品和卖点，接在产品向大标题下面。' }
      : { limit: [0, 12], rule: '产品向主标题，短促，可带谐音或符号。' };
    case 'duck_series': return { limit: [0, 8], rule: '一个系列名统领本项目所有鸭子。' };
    case 'ducks': return { limit: [30, 70], rule: '鸭设：角色气场 + 反差萌 + 一个和喝茶有关的小动作。' };
    case 'duck_box': return L.startsWith('大标题')
      ? { limit: [0, 22], rule: '包装盒大标题，可写「LINLEE林里 | XX联名」加系列名。' }
      : { limit: [0, 14], rule: '彩盒封条或修饰文案，和拆盒动作有关。' };
    case 'merch_named': return { limit: [0, 14], rule: '周边命名，句式「概念短语·联名品类」，概念短语要能接上项目主创意；非联名项目写「概念短语·品类」。' };
    case 'merch_plain': return { limit: [0, 14], rule: '实用物品直白命名，不修饰，一眼看懂是什么。' };
    case 'skin': return L === '皮肤命名'
      ? { limit: [0, 8], rule: '游戏皮肤名，要能在游戏里成立。' }
      : { limit: [0, 14], rule: '皮肤修饰文案，落到「清爽」。' };
    case 'sleeve': return { limit: [0, 14], rule: '杯套文案，纯产品向，短。' };
    default: return { limit: null, rule: '按格子名称写，短而具体。' };
  }
}

/* ---------- 相似度：去标点后的字符二元组 Jaccard ---------- */
const plain = t => String(t).replace(/[\s\p{P}\p{S}]/gu, '');
function grams(t) { const s = [...plain(t)]; if (s.length < 2) return new Set([s.join('')]); const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s[i] + s[i + 1]); return g; }
export function similarity(a, b) {
  if (plain(a) === plain(b)) return 1;
  const A = grams(a), B = grams(b); let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter || 1);
}
export const SIMILAR = 0.5;
export const clen = t => [...String(t).replace(/\s/g, '')].length;

/* ---------- 请求校验 ---------- */
function cleanProject(p) {
  p = p && typeof p === 'object' ? p : {};
  return { name: str(p.name, 80), dept: str(p.dept, 20), level: str(p.level, 4), launch: str(p.launch, 20), ip: str(p.ip, 60), ipNames: list(p.ipNames, 30, 30) };
}
function cleanBrief(b) {
  b = b && typeof b === 'object' ? b : {};
  return {
    main_idea: str(b.main_idea, 160), keywords: list(b.keywords, 8, 20), tone: str(b.tone, 60),
    products: (Array.isArray(b.products) ? b.products : []).slice(0, 12).map(x => ({ name: str(x?.name, 40), selling_point: str(x?.selling_point, 100) })).filter(x => x.name),
    constraints: list(b.constraints, 12, 120), missing: list(b.missing, 6, 80),
  };
}
function cleanSlots(slots) {
  if (!Array.isArray(slots) || !slots.length || slots.length > 8) throw new CopyError('一次最多生成 8 个格子。');
  const seen = new Set();
  return slots.map(s => {
    const key = str(s?.key, 70), row_type = str(s?.row_type, 20);
    if (!KEY_RE.test(key) || seen.has(key)) throw new CopyError('格子标识无效。');
    if (!ROW_TYPES.includes(row_type)) throw new CopyError('格子类型无效。');
    seen.add(key);
    const label = str(s.label, 30), spec = fieldSpec(row_type, label);
    const duck = row_type === 'ducks' ? { name: str(s.duck?.name, 30), trait: str(s.duck?.trait, 200), bday: str(s.duck?.bday, 20) } : undefined;
    return { key, row_type, row_name: str(s.row_name, 60), label, duck, limit: spec.limit, rule: spec.rule, existing: list(s.existing, 30, 200), rejected: list(s.rejected, 40, 200) };
  });
}

/* ---------- 模型输出校验 ---------- */
export function normalizePlan(raw) {
  if (!raw || typeof raw !== 'object') throw new CopyError('抽取结果格式不完整，请重试。', 502);
  const brief = cleanBrief(raw.brief);
  const ducks = []; const duckNames = new Set();
  for (const d of Array.isArray(raw.ducks) ? raw.ducks : []) {
    let name = str(d?.name, 24); if (!name) continue;
    if (!name.endsWith('鸭')) name += '鸭';
    if (duckNames.has(name)) continue; duckNames.add(name);
    ducks.push({ name, trait: str(d?.trait, 160) });
    if (ducks.length >= 12) break;
  }
  const merch = []; const merchNames = new Set();
  for (const m of Array.isArray(raw.merch) ? raw.merch : []) {
    const name = str(m?.name, 30); if (!name || merchNames.has(name)) continue;
    if (/鸭子?包装盒|彩盒/.test(name)) continue;
    merchNames.add(name);
    merch.push({ name, type: MERCH_TYPES.includes(m?.type) ? m.type : 'merch_named', usage: str(m?.usage, 80), remark: str(m?.remark, 80) });
    if (merch.length >= 20) break;
  }
  const allowed = new Set(['kv_campaign', 'kv_product.大标题', 'kv_product.修饰文案', 'duck_series', 'duck_box.大标题', 'duck_box.封条']);
  for (const d of ducks) allowed.add('duck:' + d.name);
  for (const m of merch) { if (m.type === 'skin') { allowed.add(`merch:${m.name}.皮肤命名`); allowed.add(`merch:${m.name}.修饰文案`); } else allowed.add('merch:' + m.name); }
  const existing = []; const ex = new Set();
  for (const e of Array.isArray(raw.existing) ? raw.existing : []) {
    let slot = str(e?.slot, 60); const text = str(e?.text, 200);
    if (slot.startsWith('duck:') && !slot.endsWith('鸭')) slot += '鸭';
    if (!text || !allowed.has(slot) || ex.has(slot + '|' + text)) continue;
    ex.add(slot + '|' + text);
    existing.push({ slot, text, status: e?.status === 'rejected' ? 'rejected' : 'candidate', note: str(e?.note, 40) });
    if (existing.length >= 80) break;
  }
  return { brief, ducks, merch, existing };
}

export function normalizeWrite(raw, slots, n = 5) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.slots)) throw new CopyError('生成结果格式不完整，请重试。', 502);
  const byKey = new Map(slots.map(s => [s.key, s]));
  const out = new Map(slots.map(s => [s.key, []]));
  for (const item of raw.slots) {
    const slot = byKey.get(item?.key); if (!slot) continue;
    const kept = out.get(slot.key); if(kept.length>=n+3)continue;
    const blocked = [...slot.existing, ...slot.rejected];
    for (const c of Array.isArray(item.candidates) ? item.candidates : []) {
      const text = str(c?.text, 200).replace(/^["“”']+|["“”']+$/g, '');
      if (!text || clen(text) < 1) continue;
      if (slot.limit && clen(text) > slot.limit[1] * 2) continue; // 明显离谱的长度直接丢
      if (blocked.some(b => similarity(b, text) >= SIMILAR)) continue;
      if (kept.some(k => similarity(k.text, text) >= SIMILAR)) continue;
      kept.push({ text, angle: COPY_ANGLES.includes(c?.angle) ? c.angle : '', why: str(c?.why, 40) });
      if (kept.length >= n + 3) break;
    }
  }
  const result = [], deficits = [];
  for (const s of slots) {
    const cands = out.get(s.key);
    const missing = COPY_ANGLES.filter(a => !cands.some(c => c.angle === a));
    if (cands.length < n || missing.length) deficits.push({ key: s.key, count: cands.length, missing_angles: missing });
    result.push({ key: s.key, candidates: cands });
  }
  return { slots: result, deficits };
}

export function normalizeReview(raw, items) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.issues)) throw new CopyError('复核结果格式不完整，请重试。', 502);
  const keys = new Set(items.map(i => i.key)); const seen = new Set(); const issues = [];
  for (const i of raw.issues) {
    const key = str(i?.key, 70), rule = REVIEW_RULES.includes(i?.rule) ? i.rule : '';
    if (!keys.has(key) || !rule || seen.has(key + rule)) continue;
    seen.add(key + rule);
    issues.push({ key, level: i?.level === 'red' ? 'red' : 'yellow', rule, hint: str(i?.hint, 60) });
    if (issues.length >= 60) break;
  }
  return { issues };
}

/* ---------- 调模型 ---------- */
async function callModel(env, fetcher, { system, user, temperature, maxTokens, timeout }) {
  const r = await fetcher(`${String(env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.DEEPSEEK_API_KEY}` }, signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({ model: env.DEEPSEEK_MODEL || 'deepseek-flash', temperature, thinking: { type: 'disabled' }, response_format: { type: 'json_object' }, max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(user) }] }),
  });
  if (!r.ok) throw new CopyError(r.status === 429 || r.status === 503 ? '模型服务暂时繁忙，请稍后重试；已有文案不受影响。' : `生成服务暂时不可用（${r.status}），已有文案不受影响。`, 502);
  const payload = await r.json();
  if (payload.choices?.[0]?.finish_reason === 'length') throw new CopyError('内容超出单次生成长度，请减少资料或格子后重试。', 502);
  const content = String(payload.choices?.[0]?.message?.content || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(content); } catch { throw new CopyError('生成结果格式不完整，请重试。', 502); }
}

async function runPlan(body, env, fetcher) {
  if (typeof body.source !== 'string' || body.source.trim().length < 20 || body.source.length > 50000) throw new CopyError('请提供 20–50,000 字项目资料。');
  const project = cleanProject(body.project);
  const raw = await callModel(env, fetcher, { system: PLAN_PROMPT, temperature: 0.2, maxTokens: 6000, timeout: 100000,
    user: { project, evidence: [{ source_id: 'project-material', content: body.source }], instructions: str(body.instructions, 2000) } });
  return normalizePlan(raw);
}
async function runWrite(body, env, fetcher) {
  const slots = cleanSlots(body.slots);
  const n = Math.min(8, Math.max(5, Number.isInteger(body.n) ? body.n : 5));
  const raw = await callModel(env, fetcher, { system: writePrompt(n), temperature: 0.9, maxTokens: 6000, timeout: 100000,
    user: { project: cleanProject(body.project), brief: cleanBrief(body.brief), slots: slots.map(({ key, row_type, row_name, label, duck, limit, rule, existing, rejected }) => ({ key, row_name, label, row_type, duck, limit: limit ? `${limit[0] ? limit[0] + '–' : '≤'}${limit[1]} 字` : '不限', rule, existing, rejected })) } });
  return normalizeWrite(raw, slots, n);
}
async function runReview(body, env, fetcher) {
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 120).map(i => ({ key: str(i?.key, 70), row_name: str(i?.row_name, 60), label: str(i?.label, 30), text: str(i?.text, 300) })).filter(i => KEY_RE.test(i.key) && i.text);
  if (!items.length) throw new CopyError('先选好文案再做模型复核。');
  const rule_issues = (Array.isArray(body.rule_issues) ? body.rule_issues : []).slice(0, 120).map(i => ({ key: str(i?.key, 70), rule: str(i?.rule, 40) }));
  const raw = await callModel(env, fetcher, { system: REVIEW_PROMPT, temperature: 0.2, maxTokens: 4000, timeout: 90000,
    user: { project: cleanProject(body.project), constraints: list(body.constraints, 12, 120), rule_issues, items } });
  return normalizeReview(raw, items);
}

/* ---------- 入口：限流 + 分发 ---------- */
export function createCopydeskHandler({ fetcher = modelFetch, now = Date.now, perClient = 80, total: totalLimit = 800, concurrent = 3 } = {}) {
  let windowStart = now(), total = 0;
  const clients = new Map(), running = new Map();
  return async function ({ request, env, clientIp, account }) {
    if (request.method !== 'POST') return json({ error: '请使用 POST 请求。' }, 405);
    const origin = request.headers.get('origin');
    const allowedOrigins = String(env.PUBLIC_ORIGINS || new URL(request.url).origin).split(',').map(x => x.trim()).filter(Boolean);
    if (origin && !allowedOrigins.includes(origin)) return json({ error: '请求来源不匹配。' }, 403);
    if (!env.DEEPSEEK_API_KEY) return json({ error: '生成服务尚未配置。已有文案仍可编辑和导出。' }, 503);
    if (Number(request.headers.get('content-length')) > 300000) return json({ error: '资料过长，请控制在 5 万字以内。' }, 413);
    let body;
    try { const raw = Buffer.isBuffer(request._rawBodyBuffer) ? request._rawBodyBuffer.toString('utf8') : await request.text(); if (Buffer.byteLength(raw,'utf8') > 300000) return json({ error: '资料过长，请控制在 5 万字以内。' }, 413); body = JSON.parse(raw); }
    catch { return json({ error: '请求内容无效。' }, 400); }
    const mode = body?.mode;
    if (!['plan', 'write', 'review'].includes(mode)) return json({ error: '请求内容无效。' }, 400);
    if (now() - windowStart >= 3600000) { windowStart = now(); total = 0; clients.clear(); }
    const key = createHash('sha256').update(String(clientIp || 'unknown')).digest('hex');
    const used = clients.get(key) || 0;
    if (used >= perClient || total >= totalLimit) return json({ error: '生成请求较多，请稍后再试；已有文案不受影响。' }, 429);
    if ((running.get(key) || 0) >= concurrent) return json({ error: '当前生成任务较多，请稍候。' }, 429);
    clients.set(key, used + 1); total++;
    running.set(key, (running.get(key) || 0) + 1);
    try {
      const call = trackModelFetch(fetcher, {env,account,tool:'copydesk',operation:mode});
      const result = mode === 'plan' ? await runPlan(body, env, call) : mode === 'write' ? await runWrite(body, env, call) : await runReview(body, env, call);
      return json({ result });
    } catch (e) {
      if (e instanceof CopyError) return json({ error: e.message }, e.status);
      const diagnostic = String(e?.cause?.code || e?.code || e?.name || 'UnknownError').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
      console.error(JSON.stringify({ event: 'copydesk_generation_failed', mode, code: diagnostic }));
      return json({ error: e?.name === 'TimeoutError' || e?.name === 'AbortError' ? '生成超时，请稍后重试；已有文案不受影响。' : '生成连接中断，请稍后重试。' }, 502);
    } finally {
      const left = (running.get(key) || 1) - 1; if (left > 0) running.set(key, left); else running.delete(key);
    }
  };
}
