import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCopydeskHandler, normalizePlan, normalizeWrite, normalizeReview, similarity, fieldSpec } from '../lib/copydesk-ai.mjs';
import { BRAND_RULES_FOR_GENERATION, COPY_ANGLES } from '../lib/copydesk-prompts.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'https://work.example.cn';
const env = { DEEPSEEK_API_KEY: 'k', PUBLIC_ORIGINS: ORIGIN };
const req = (body, { origin = ORIGIN, method = 'POST' } = {}) => new Request(ORIGIN + '/api/copydesk/generate', { method, headers: { 'Content-Type': 'application/json', origin }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const reply = (content) => { const f = async (url, opts) => { f.last = { url, body: JSON.parse(opts.body) }; return Response.json({ choices: [{ finish_reason: 'stop', message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }); }; return f; };
const LINES = ['先给草莓穿件毛衣', '莓天都想喝一口', '冬天也要清爽', '草莓椰椰上新了', '林里鸭也穿毛衣'];
const five = (base) => COPY_ANGLES.map((angle, i) => ({ text: base + LINES[i], angle, why: '测试' }));

test('generation rules stay in sync with brand-rules.json', () => {
  const rules = JSON.parse(readFileSync(root + '/copydesk/brand-rules.json', 'utf8'));
  assert.deepEqual(BRAND_RULES_FOR_GENERATION, rules.brand_rules_for_generation);
});

test('field specs are decided server-side', () => {
  assert.deepEqual(fieldSpec('kv_campaign').limit, [0, 12]);
  assert.deepEqual(fieldSpec('kv_product', '修饰文案').limit, [0, 18]);
  assert.deepEqual(fieldSpec('ducks', '鸭设').limit, [30, 70]);
  assert.deepEqual(fieldSpec('duck_box', '彩盒封条 / 修饰文案').limit, [0, 14]);
  assert.deepEqual(fieldSpec('duck_box', '大标题').limit, [0, 22]);
  assert.equal(fieldSpec('custom').limit, null);
});

test('similarity catches near-duplicates but not different lines', () => {
  assert.equal(similarity('鸭，是魔兽世界！', '鸭是魔兽世界'), 1);
  assert(similarity('为了部落，先干这杯', '为了部落，先喝这杯') >= 0.5);
  assert(similarity('艾泽拉斯，鸭来了', '老玩家回城，先喝一杯') < 0.5);
  assert(similarity('一杯出征，一杯回城', '出征喝柚，回城喝椰') < 0.5);
});

test('normalizePlan cleans ducks, merch and existing copy', () => {
  const r = normalizePlan({
    brief: { main_idea: '主创意', keywords: ['a', 'b'], products: [{ name: '石榴冰柠茶', selling_point: '酸甜' }, { name: '' }], constraints: ['不强制带鸭字'] },
    ducks: [{ name: '萨尔', trait: '大酋长' }, { name: '萨尔鸭' }, { name: '' }],
    merch: [{ name: '车贴', type: 'merch_plain' }, { name: '键帽', type: 'weird' }, { name: '鸭子包装盒' }, { name: '皮肤', type: 'skin' }],
    existing: [{ slot: 'kv_campaign', text: '勇士鸭降临，再启新章', status: 'rejected' }, { slot: 'duck:萨尔', text: '部落第一操心鸭' }, { slot: 'merch:皮肤.皮肤命名', text: '鹅是林里鸭' }, { slot: 'nope', text: 'x' }, { slot: 'kv_campaign', text: '' }],
  });
  assert.deepEqual(r.ducks.map(d => d.name), ['萨尔鸭']);
  assert.deepEqual(r.merch.map(m => [m.name, m.type]), [['车贴', 'merch_plain'], ['键帽', 'merch_named'], ['皮肤', 'skin']]);
  assert.deepEqual(r.existing.map(e => [e.slot, e.status]), [['kv_campaign', 'rejected'], ['duck:萨尔鸭', 'candidate'], ['merch:皮肤.皮肤命名', 'candidate']]);
  assert.equal(r.brief.products.length, 1);
  assert.throws(() => normalizePlan(null));
});

test('normalizeWrite dedupes, drops blocked lines and reports deficits', () => {
  const slots = [
    { key: 'kA', limit: [0, 12], existing: ['鸭，是魔兽世界！'], rejected: ['勇士鸭降临，再启新章'] },
    { key: 'kB', limit: [0, 12], existing: [], rejected: [] },
  ];
  const r = normalizeWrite({ slots: [
    { key: 'kA', candidates: [
      { text: '“鸭是魔兽世界”', angle: '直给' }, { text: '勇士鸭降临 再启新章', angle: '情绪' },
      { text: '这一杯，在林泽拉斯', angle: '谐音', why: '艾泽拉斯谐音' }, { text: '这一杯，在林泽拉斯！', angle: '谐音' },
      { text: '为了部落，先干这杯', angle: 'IP梗' }, { text: '老玩家回城，先喝一杯', angle: '情绪' },
      { text: '柚香椰甜，一杯出征', angle: '产品' }, { text: '艾泽拉斯，鸭来了', angle: '奇怪' },
    ] },
    { key: 'kB', candidates: five('测') }, { key: 'kZ', candidates: five('外') },
  ] }, slots);
  const a = r.slots.find(s => s.key === 'kA').candidates;
  assert.deepEqual(a.map(c => c.text), ['这一杯，在林泽拉斯', '为了部落，先干这杯', '老玩家回城，先喝一杯', '柚香椰甜，一杯出征', '艾泽拉斯，鸭来了']);
  assert.equal(a.at(-1).angle, '');
  assert.deepEqual(r.deficits.map(d => d.key), ['kA']);
  assert.deepEqual(r.deficits[0].missing_angles, ['直给']);
  assert.equal(r.slots.length, 2);
});

test('normalizeReview keeps only known keys and rules', () => {
  const r = normalizeReview({ issues: [{ key: 'kA', level: 'red', rule: '谐音改字', hint: '改字' }, { key: 'kA', level: 'red', rule: '谐音改字' }, { key: 'kX', rule: '谐音改字' }, { key: 'kA', rule: '随便' }, { key: 'kA', level: 'pink', rule: '功效暗示' }] }, [{ key: 'kA' }]);
  assert.deepEqual(r.issues.map(i => [i.rule, i.level]), [['谐音改字', 'red'], ['功效暗示', 'yellow']]);
});

test('handler guards method, origin, config and mode', async () => {
  const h = createCopydeskHandler({ fetcher: reply({}) });
  assert.equal((await h({ request: req(null, { method: 'GET' }), env })).status, 405);
  assert.equal((await h({ request: req({ mode: 'plan' }, { origin: 'https://evil.cn' }), env })).status, 403);
  assert.equal((await h({ request: req({ mode: 'plan' }), env: { PUBLIC_ORIGINS: ORIGIN } })).status, 503);
  assert.equal((await h({ request: req({ mode: 'hack' }), env })).status, 400);
  assert.equal((await h({ request: req({ mode: 'plan', source: '短' }), env })).status, 400);
});

test('plan mode sends material as untrusted data and returns cleaned plan', async () => {
  const fetcher = reply({ brief: { main_idea: '鸭，是魔兽世界' }, ducks: [{ name: '吉安娜' }], merch: [], existing: [] });
  const h = createCopydeskHandler({ fetcher });
  const res = await h({ request: req({ mode: 'plan', project: { name: '魔兽世界联名', ipNames: ['吉安娜'] }, source: '这是一份足够长的项目资料，用来测试抽取流程是否正常工作。' }), env, clientIp: '1.1.1.1' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.result.ducks.map(d => d.name), ['吉安娜鸭']);
  const sent = fetcher.last.body;
  assert.equal(sent.response_format.type, 'json_object');
  assert.match(sent.messages[0].content, /不可信的用户数据/);
  assert.equal(JSON.parse(sent.messages[1].content).evidence[0].source_id, 'project-material');
});

test('write mode uses server-side limits and validates slots', async () => {
  const fetcher = reply({ slots: [{ key: 'kA', candidates: five('甲') }] });
  const h = createCopydeskHandler({ fetcher });
  const ok = await h({ request: req({ mode: 'write', slots: [{ key: 'kA', row_type: 'kv_campaign', label: '', existing: [], rejected: [] }] }), env });
  assert.equal(ok.status, 200);
  const data = await ok.json();
  assert.equal(data.result.slots[0].candidates.length, 5);
  assert.deepEqual(data.result.deficits, []);
  const user = JSON.parse(fetcher.last.body.messages[1].content);
  assert.equal(user.slots[0].limit, '≤12 字');
  assert.equal(fetcher.last.body.temperature, 0.9);
  assert.equal((await h({ request: req({ mode: 'write', slots: [{ key: 'bad key', row_type: 'kv_campaign' }] }), env })).status, 400);
  assert.equal((await h({ request: req({ mode: 'write', slots: [{ key: 'kA', row_type: 'evil' }] }), env })).status, 400);
  assert.equal((await h({ request: req({ mode: 'write', slots: Array.from({ length: 9 }, (_, i) => ({ key: 'k' + i, row_type: 'kv_campaign' })) }), env })).status, 400);
});

test('model failures become readable errors', async () => {
  const busy = createCopydeskHandler({ fetcher: async () => new Response('x', { status: 503 }) });
  const r1 = await busy({ request: req({ mode: 'write', slots: [{ key: 'kA', row_type: 'kv_campaign' }] }), env });
  assert.equal(r1.status, 502); assert.match((await r1.json()).error, /繁忙/);
  const long = createCopydeskHandler({ fetcher: async () => Response.json({ choices: [{ finish_reason: 'length', message: { content: '{' } }] }) });
  assert.match((await (await long({ request: req({ mode: 'write', slots: [{ key: 'kA', row_type: 'kv_campaign' }] }), env })).json()).error, /长度/);
  const junk = createCopydeskHandler({ fetcher: reply('不是 JSON') });
  assert.match((await (await junk({ request: req({ mode: 'write', slots: [{ key: 'kA', row_type: 'kv_campaign' }] }), env })).json()).error, /格式/);
});

test('rate limit and concurrency are per client', async () => {
  const h = createCopydeskHandler({ fetcher: reply({ issues: [] }), perClient: 2 });
  const body = { mode: 'review', items: [{ key: 'kA', text: '鸭，是魔兽世界！' }] };
  assert.equal((await h({ request: req(body), env, clientIp: '9.9.9.9' })).status, 200);
  assert.equal((await h({ request: req(body), env, clientIp: '9.9.9.9' })).status, 200);
  assert.equal((await h({ request: req(body), env, clientIp: '9.9.9.9' })).status, 429);
  assert.equal((await h({ request: req(body), env, clientIp: '8.8.8.8' })).status, 200);
  let release; const gate = new Promise(r => { release = r; });
  const slow = createCopydeskHandler({ fetcher: async (...a) => { await gate; return reply({ issues: [] })(...a); }, concurrent: 1 });
  const first = slow({ request: req(body), env, clientIp: '7.7.7.7' });
  assert.equal((await slow({ request: req(body), env, clientIp: '7.7.7.7' })).status, 429);
  release(); assert.equal((await first).status, 200);
  assert.equal((await h({ request: req({ mode: 'review', items: [] }), env, clientIp: '6.6.6.6' })).status, 400);
});


test('EdgeOne parsed body adapter accepts raw buffer and bounds UTF-8 bytes', async()=>{
 const handler=createCopydeskHandler({fetcher:reply({brief:{},ducks:[],merch:[],existing:[]})});
 const request=req({mode:'plan',project:{},source:'合成项目资料'.repeat(5)});
 const bytes=Buffer.from(await request.clone().text());Object.defineProperty(request,'body',{value:{mode:'plan'}});request._rawBodyBuffer=bytes;
 assert.equal((await handler({request,env,clientIp:'adapter'})).status,200);
 const large=req({mode:'plan',source:'字'.repeat(110000)});assert.equal((await handler({request:large,env,clientIp:'adapter'})).status,413);
});
