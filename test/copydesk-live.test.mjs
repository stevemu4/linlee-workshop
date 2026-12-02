import { readFileSync } from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict'; import { webcrypto as crypto } from 'node:crypto'; import test from 'node:test'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const source = readFileSync(root + '/copydesk/index.html', 'utf8').split('<script>')[1].split('</script>')[0].replace('init();', '');
const ANGLES = ['直给', '谐音', '情绪', '产品', 'IP梗'];
const SAMPLE = ['先给草莓穿件毛衣', '莓天都想喝一口', '冬天也要清爽一点', '草莓椰椰上新啦', '林里鸭也穿毛衣', '毛线球滚了一地', '一口草莓先到'];

function harness() {
  const store = new Map(), nodes = new Map(), calls = [];
  const node = key => { if (!nodes.has(key)) nodes.set(key, { innerHTML: '', textContent: '', style: {}, value: '', classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {}, click() {} }); return nodes.get(key); };
  const doc = { querySelector: node, addEventListener() {}, documentElement: { dataset: {} }, hidden: false };
  const win = { addEventListener() {}, parent: null, location: { search: '' } }; win.parent = win; win.top = win;
  let responder = () => ({ status: 500, body: { error: 'no mock' } });
  const fetch = async (path, opts = {}) => { const body = opts.body ? JSON.parse(opts.body) : null; calls.push({ path, body }); const r = await responder(path, body); return { ok: r.status < 400, status: r.status, json: async () => r.body }; };
  const ctx = vm.createContext({ console, crypto, TextEncoder, URL, URLSearchParams, Blob, AbortSignal, fetch, document: doc, window: win, sessionStorage: { setItem() {}, getItem() { return null; } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), get length() { return store.size; }, key: i => [...store.keys()][i] },
    location: { origin: 'http://localhost' }, setTimeout: (fn) => 0, clearTimeout() {}, setInterval() {}, matchMedia: () => ({ matches: false }), requestAnimationFrame() {} });
  vm.runInContext(source, ctx);
  vm.runInContext("const s=c=>({...c,st:'s'}), x=c=>({...c,st:'r'});", ctx);
  return { run: s => vm.runInContext(s, ctx), j: s => JSON.parse(vm.runInContext('JSON.stringify(' + s + ')', ctx)), calls, store, nodes, respond: fn => { responder = fn; } };
}
const writeReply = body => ({ status: 200, body: { result: { slots: body.slots.map((s, i) => ({ key: s.key, candidates: ANGLES.map((angle, j) => ({ text: `${SAMPLE[(i + j) % SAMPLE.length]}${s.key.slice(-3)}`, angle, why: '测试' })) })), deficits: [] } } });

test('rowsFromPlan builds the fixed template and brings in plan copy', async () => {
  const h = harness(); await h.run('init()');
  h.run(`globalThis.plan={brief:{main_idea:'草莓也要穿毛衣'},ducks:[{name:'草莓毛衣鸭',trait:'怕冷'}],merch:[{name:'暖手挂件',type:'merch_named'},{name:'车贴',type:'merch_plain'},{name:'皮肤',type:'skin'},{name:'杯套',type:'sleeve'}],existing:[{slot:'kv_campaign',text:'草莓也要穿毛衣',status:'candidate'},{slot:'kv_campaign',text:'旧主题',status:'rejected'},{slot:'duck:草莓毛衣鸭',text:'方案里的鸭设'}]};
    globalThis.rows=rowsFromPlan(plan,{launch:'2026-12-03'})`);
  assert.deepEqual(h.j('rows.map(r=>r.type)'), ['kv_campaign', 'kv_product', 'duck_series', 'ducks', 'duck_box', 'merch_named', 'merch_plain', 'skin', 'sleeve']);
  assert.deepEqual(h.j("rows[0].fields[0].cands.map(c=>[c.t,c.st,c.src])"), [['草莓也要穿毛衣', 'c', 'plan'], ['旧主题', 'r', 'plan']]);
  assert.equal(h.run("rows[3].ducks[0].bday"), '12月3日');
  assert.equal(h.run("rows[3].ducks[0].trait"), '怕冷');
  assert.equal(h.run("rows[3].ducks[0].prof.cands[0].t"), '方案里的鸭设');
  assert.equal(h.run("rows[6].remark"), '实用物品不作过多修饰');
  assert.deepEqual(h.j("rows[7].fields.map(f=>f.label)"), ['皮肤命名', '修饰文案']);
  assert.equal(h.run("rows[8].fields.length"), 0);
});

test('regenerating keeps selected, handwritten and rejected copy', async () => {
  const h = harness(); await h.run('init()');
  h.run(`globalThis.old=[R('kv_campaign','活动主题（KV文案）',[F('',[s(a('已选主题','直给')),x(a('划掉的','情绪')),a('普通候选','产品'),mn('手写一条')])],'旧备注'),R('merch_named','老周边',[F('',[s(mn('老周边·联名杯'))])]),R('merch_named','空周边',[F('',[a('没人选')])])];
    globalThis.fresh=[R('kv_campaign','活动主题（KV文案）',[F('',[pl('方案主题')])])];
    globalThis.out=mergeRows(old,fresh)`);
  assert.deepEqual(h.j("out[0].fields[0].cands.map(c=>c.t)"), ['已选主题', '划掉的', '手写一条', '方案主题']);
  assert.equal(h.run("out[0].remark"), '旧备注');
  assert.deepEqual(h.j("out.map(r=>r.name)"), ['活动主题（KV文案）', '老周边']);
});

test('live generation: plan, template, ≥5 candidates per cell, rule precheck', async () => {
  const h = harness(); await h.run('init()');
  h.run(`localStorage.setItem('linlee-projects-v3',JSON.stringify({format:'linlee-projects',projects:[{id:'p1',target:{name:'草莓上新',launch:'2026-12-03',level:'A'}}]}));refreshProjects();S.pid='project:p1';`);
  h.run(`cur().pasted='12月草莓项目方案：主创意是草莓也要穿毛衣，两波节奏，周边是毛绒暖手挂件。'`);
  h.respond((path, body) => {
    if (path === '/api/feishu/session') return { status: 200, body: { configured: true, connected: false } };
    if (body.mode === 'plan') return { status: 200, body: { result: { brief: { main_idea: '草莓也要穿毛衣', constraints: [] }, ducks: [{ name: '草莓毛衣鸭', trait: '怕冷' }], merch: [{ name: '暖手挂件', type: 'merch_named', usage: '', remark: '' }], existing: [{ slot: 'kv_campaign', text: '草莓也要穿毛衣', status: 'candidate', note: '方案原文' }] } } };
    if (body.mode === 'write') { assert(body.slots.length <= 6); assert(body.project.name === '草莓上新'); return writeReply(body); }
  });
  await h.run('runLive()');
  assert.equal(h.run('S.running'), false);
  assert.equal(h.run('S.agent[S.pid].error'), '');
  const counts = h.run("slotsInOrder(cur()).map(o=>o.f.cands.filter(c=>c.src==='ai').length)");
  assert(counts.length >= 8 && counts.every(n => n >= 5), String(counts));
  assert.equal(h.run("cur().rows[0].fields[0].cands[0].src"), 'plan');
  assert.equal(h.run("cur().brief.main_idea"), '草莓也要穿毛衣');
  assert.equal(h.run('cur().review.state'), 'ready');
  const writes = h.calls.filter(c => c.body?.mode === 'write');
  assert(writes.length >= 2, 'batched');
  assert(h.store.get('linleework-copydesk-preview-v1:project%3Ap1').includes('草莓也要穿毛衣'));
});

test('single-cell regen sends negatives and retires unselected AI lines', async () => {
  const h = harness(); await h.run('init()');
  h.run(`localStorage.setItem('linlee-projects-v3',JSON.stringify({format:'linlee-projects',projects:[{id:'p2',target:{name:'测试',launch:'2026-12-03'}}]}));refreshProjects();S.pid='project:p2';
    const f=cur().rows[0].fields[0]; f.cands=[s(a('选中的','直给')),a('旧的一','情绪'),x(a('划掉的','产品')),mn('手写的')]; globalThis.fid=f.id;`);
  let sent;
  h.respond((path, body) => { if (body?.mode === 'write') { sent = body.slots[0]; return writeReply(body); } return { status: 200, body: { configured: false } }; });
  await h.run('regenLive(fid)');
  assert.deepEqual(sent.rejected, ['划掉的']);
  assert.deepEqual(sent.existing, ['选中的', '旧的一', '手写的']);
  assert.equal(sent.row_type, 'kv_campaign');
  assert.deepEqual(h.j("findField(cur(),fid).f.cands.slice(0,4).map(c=>c.st)"), ['s', 'r', 'r', 'c']);
  assert.equal(h.run("findField(cur(),fid).f.cands.filter(c=>c.src==='ai'&&c.st==='c').length"), 5);
  h.respond(() => ({ status: 503, body: { error: '生成服务尚未配置。' } }));
  await h.run('regenLive(fid)');
  assert.equal(h.nodes.get('#toast').textContent, '生成服务尚未配置。');
});

test('model review stays attached to the text it reviewed', async () => {
  const h = harness(); await h.run('init()');
  h.run(`localStorage.setItem('linlee-projects-v3',JSON.stringify({format:'linlee-projects',projects:[{id:'p3',target:{name:'测试'}}]}));refreshProjects();S.pid='project:p3';
    const f=cur().rows[0].fields[0]; f.cands=[s(a('「桃」喜回归','谐音'))]; globalThis.fid=f.id; precheck(cur());`);
  h.respond((path, body) => ({ status: 200, body: { result: { issues: [{ key: body.items[0].key, level: 'yellow', rule: '谐音改字', hint: '讨喜改桃喜' }] } } }));
  await h.run('modelReview()');
  assert(h.run("allIssues(cur()).some(i=>i.rule==='模型复核 · 谐音改字')"));
  h.run("findField(cur(),fid).f.cands[0].t='桃桃回来了'");
  assert(!h.run("allIssues(cur()).some(i=>i.rule.startsWith('模型复核'))"));
});

test('backup import never overwrites an existing project', async () => {
  const h = harness(); await h.run('init()');
  h.run(`localStorage.setItem('linlee-projects-v3',JSON.stringify({format:'linlee-projects',projects:[{id:'p4',target:{name:'原项目'}}]}));refreshProjects();`);
  h.run("createProject('独立项目')");
  const backup = h.run(`JSON.stringify({format:'linleework-copydesk-preview',version:1,projects:[P['project:p4'],cur(),{...cur(),id:'wow',demo:true},{id:'project:bad'}]})`);
  h.run(`P['project:p4'].name='本地改过'`);
  h.run(`importBackup(${JSON.stringify(backup)})`);
  assert.equal(h.run("P['project:p4'].name"), '本地改过');
  assert(h.run("Object.values(P).some(p=>p.id.startsWith('project:p4~')&&p.name==='原项目（导入）')"));
  assert(h.run("Object.values(P).some(p=>p.id.startsWith('copydesk:')&&p.name==='独立项目（导入）')"));
  assert.match(h.nodes.get('#toast').textContent, /导入 2 个项目，跳过 2 个/);
  const fresh = harness(); await fresh.run('init()');
  fresh.run(`importBackup(${JSON.stringify(backup)})`);
  assert.equal(fresh.run('cur().name'), '原项目');
  assert.equal(fresh.run('Object.keys(P).length'), 2);
  h.run(`importBackup('not json')`); assert.match(h.nodes.get('#toast').textContent, /读不了/);
});

test('material is capped at 50,000 characters', async () => {
  const h = harness(); await h.run('init()');
  h.run(`globalThis.mp={docs:[{title:'甲',text:'字'.repeat(40000)},{title:'乙',text:'字'.repeat(20000)}],pasted:''}`);
  assert.equal(h.run('materialOf(mp).text.length'), 50000);
  assert.equal(h.run('materialOf(mp).cut'), true);
});

function liveProject(h) {
 h.run(`localStorage.setItem('linlee-projects-v3',JSON.stringify({format:'linlee-projects',projects:[{id:'regression',target:{name:'回归项目'}}]}));refreshProjects();S.pid='project:regression';globalThis.fid=cur().rows[0].fields[0].id;`);
}
test('incomplete retry is reported from cumulative candidates, never false success', async()=>{
 const h=harness();await h.run('init()');liveProject(h);
 h.respond((path,body)=>({status:200,body:{result:{slots:body.slots.map(s=>({key:s.key,candidates:[{text:'只返回这一条',angle:'直给'}]})),deficits:[]}}}));
 const result=await h.run('writeSlots(cur(),slotsInOrder(cur()))');
 assert.equal(result.failed,6);assert.equal(result.deficits.length,6);assert.equal(h.calls.filter(c=>c.body?.mode==='write').length,2);
});
test('inflight regen preserves newly selected AI and plan originals; partial results keep old AI',async()=>{
 const h=harness();await h.run('init()');liveProject(h);
 h.run(`findField(cur(),fid).f.cands=[a('请求前的候选','直给'),pl('方案原句'),mn('我的文案')]`);
 h.respond((path,body)=>{h.run("findField(cur(),fid).f.cands[0].st='s'");return writeReply(body)});
 await h.run('regenLive(fid)');assert.deepEqual(h.j('findField(cur(),fid).f.cands.slice(0,3).map(c=>c.st)'),['s','c','c']);
 h.run(`findField(cur(),fid).f.cands=[a('还要保留','情绪')]`);
 h.respond((path,body)=>({status:200,body:{result:{slots:[{key:body.slots[0].key,candidates:[{text:'不足五条',angle:'直给'}]}]}}}));
 await h.run('regenLive(fid)');assert.equal(h.run('findField(cur(),fid).f.cands[0].st'),'c');assert.match(h.nodes.get('#toast').textContent,/旧候选继续保留/);
});
test('failed worker waits for other in-flight writes before clearing running state',async()=>{
 const h=harness();await h.run('init()');liveProject(h);
 h.run("cur().rows.push(R('merch_named','周边',[F('',[])]))");
 let finish;let calls=0;
 h.respond(async(path,body)=>{if(++calls===1)return{status:401,body:{error:'请登录'}};await new Promise(r=>finish=r);return writeReply(body)});
 let settled=false;const task=h.run('writeSlots(cur(),slotsInOrder(cur()))').then(()=>{},()=>{settled=true});
 await new Promise(r=>setImmediate(r));assert.equal(settled,false);finish();await task;assert.equal(settled,true);
});
test('template merge retains field identity, seal copy, orphan rejections and manual notes',async()=>{
 const h=harness();await h.run('init()');liveProject(h);
 h.run(`globalThis.before=blankRows();before[4].fields[1].cands=[mn('我写的封条')];before[4].remark='我的备注';before.push(R('merch_named','取消的周边',[F('',[x(a('不能再用'))])]));globalThis.after=mergeRows(before,rowsFromPlan({ducks:[],merch:[],existing:[]},cur()))`);
 assert.equal(h.run('after[4].fields[1].id'),h.run('before[4].fields[1].id'));assert.equal(h.run('after[4].fields[1].cands[0].t'),'我写的封条');assert.equal(h.run('after[5].fields[0].cands[0].st'),'r');
});
test('review is invalidated by context edits and completion flags do not cross review versions',async()=>{
 const h=harness();await h.run('init()');liveProject(h);h.run(`findField(cur(),fid).f.cands=[s(a('测试文案'))]`);
 h.respond((path,body)=>({status:200,body:{result:{issues:[{key:body.items[0].key,rule:'谐音改字',level:'yellow',hint:'核查'}]}}}));
 await h.run('modelReview()');h.run(`cur().review.model[0].done=true;cur().ip='另一个 IP'`);assert.equal(h.run('modelIssues(cur()).length'),0);await h.run('modelReview()');assert.equal(h.run('modelIssues(cur())[0].done'),false);
});
test('download BOM imports safely, invalid nested data is refused',async()=>{
 const h=harness();await h.run('init()');liveProject(h);
 const text=h.run(`JSON.stringify({format:'linleework-copydesk-preview',projects:[JSON.parse(serializeDraft(cur()))]})`);
 h.run(`importBackup(${JSON.stringify('\ufeff'+text)})`);assert.match(h.nodes.get('#toast').textContent,/导入 1/);
 assert.equal(h.run(`validDraft({...cur(),rows:[{...cur().rows[0],type:'ducks',ducks:undefined}]})`),false);
 assert.equal(h.run(`validDraft({...cur(),docs:[{title:'坏格式',url:'x',text:'资料',chars:3,warnings:'非数组'}]})`),false);
 assert.equal(h.run(`validDraft({...cur(),review:{...cur().review,issues:[{rowId:'" onclick="bad'}]}})`),false);
});
test('reading refuses lookalike Feishu domains and stops at twenty documents',async()=>{
 const h=harness();await h.run('init()');liveProject(h);const before=h.calls.filter(c=>c.path==='/api/feishu/document').length;
 await h.run(`readFeishu(['https://evilfeishu.cn/docx/Exampled682emn'])`);assert.equal(h.calls.filter(c=>c.path==='/api/feishu/document').length,before);
 h.run(`cur().docs=Array.from({length:20},(_,i)=>({url:'https://test.feishu.cn/docx/Exampled682e'+i,text:'资料',title:'文档',chars:2,warnings:[]}))`);
 await h.run(`readFeishu(['https://test.feishu.cn/docx/Examplef48bf9b28'])`);assert.equal(h.calls.filter(c=>c.path==='/api/feishu/document').length,before);assert.equal(h.run('cur().docs.length'),20);assert.match(h.nodes.get('#toast').textContent,/20/);
});
