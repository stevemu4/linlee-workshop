/* ===== boot.js：标签页切换与启动 ===== */
let currentTab='calc';
const TABS=['calc','materials','lib','hist','records','data'];
function showTab(name){
  if(['calc','materials'].includes(name)&&!projActive()){showHome();return}
  currentTab=name;$('#home').hidden=true;renderStrip();
  $$('.tab').forEach(t=>t.setAttribute('aria-selected',t.dataset.tab===name));
  TABS.forEach(k=>$('#tab-'+k).hidden=k!==name);
  if(name==='calc'){const R=compute();renderChart(R)}
  if(name==='materials')renderMaterials();
  if(name==='records')renderRecords();
  if(name==='lib')renderLib();
  if(name==='hist')renderHist();
  if(name==='data')renderDataTab();
}
$('.tabs').addEventListener('click',e=>{const b=e.target.closest('.tab');if(b)showTab(b.dataset.tab)});
buildData();
$('#asof').textContent=`${DATA.length} 个对标 · 数据截至 ${md(ASOF)}`;
projectsBoot();
// 演示版：打开就是魔兽抹茶项目的验算（目标 = 魔兽上线 7 天这三款的实际杯数）
if(typeof DEMO!=='undefined'&&DEMO==='matcha'&&!PROJ.projects.some(p=>p.name==='魔兽抹茶（验算）')){
  const p=projCreate({name:'魔兽抹茶（验算）',level:'A',tag:'IP联名',launch:'2026-10-16'});
  const mw=DATA.find(x=>x.name==='魔兽联名上新项目'),id=mw?mw.id+'::':'';
  Object.assign(p.target,{stores:1980,sel:recommendations(DATA,{date:'2026-10-16',N:7,level:'A',tag:'IP联名',count:3,back:''}).map(x=>x.p.id)});
  Object.assign(p.materials,matExampleData(),{example:true,exampleName:'warcraft',mix:'sku',bench:'example',tier:4,customCups:85454,
    mapping:{'香柚抹茶奶｜冷':id+'柚见浓抹奶（不含柠）','热香柚抹茶奶｜热':id+'热柚见浓抹奶（不含柠）'}});
  if(projInsert(p)){projApply(p,'演示：目标杯数填的是魔兽上线 7 天这三款的实际杯数 85,454 杯');showTab('materials')}
}

if (WORKSHOP_EMBEDDED) {
  window.workshopFlush=()=>{
    if(!projFlush() || (LS.memory && projActive()))throw new Error('测算项目尚未保存，请先处理保存提示。');
    if(OCR.busy||DOCA.busy||FS.pending||FS.aiController)throw new Error('请等测算当前操作完成后再切换项目。');
  };
  if(cloudProject){
    $('#home h1').textContent=cloudProject.space==='device'?'给这个本机项目添加测算':'给这个云端项目添加测算';
    $('#home .sub').textContent=cloudProject.space==='device'?'测算参数、配方和记录保存在当前浏览器。':cloudProject.hint?'级别、类型和上线日已按项目看板带好，确认一下就能创建；测算参数、配方和记录会随项目同步。':'填写级别和日期后，测算参数、配方和记录会随项目同步。';
  }
  document.documentElement.dataset.workshop = 'true';
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    if (event.data?.type === 'linleework-theme' && ['light', 'dark'].includes(event.data.theme)) {
      document.documentElement.dataset.theme = event.data.theme;
    }
    if (!cloudProject && event.data?.type === 'linleework-open-project') workshopOpenProject(event.data.project);
  });
  // 项目管理点「去测算」：按同一个项目 ID 打开；没有就用项目名、级别、类型、上线日新建。只建项目，不改任何测算口径。
  function workshopOpenProject(input) {
    if (!input || typeof input.id !== 'string' || !input.id || input.id.length > 100 || typeof input.name !== 'string' || input.name.length > 200) return;
    if (!projFlush()) { toast('先处理保存失败或版本冲突'); return; }
    const stored = projReadStore() || [];
    if (stored.some(x => x.id === input.id) || PROJ.projects.some(x => x.id === input.id)) {
      if (projSwitch(input.id, '已打开项目管理里的这个项目')) showTab('calc');
      return;
    }
    const p = projCreate({name: input.name, level: input.level, tag: input.tag, launch: input.launch});
    p.id = input.id;
    if (projInsert(p)) {
      projApply(p, '已从项目管理带入项目名、级别、类型和上线日，接着选对标就行');
      showTab('calc');
    }
  }
  $('#workshopBriefing').onclick = () => {
    if (!projFlush()) {
      toast('先处理保存失败或版本冲突');
      return;
    }
    const project = projActive();
    if (!project) return;
    window.parent.postMessage({
      type: 'linleework-briefing',
      project: {id: project.id, name: project.name, launch: project.target.launch || ''}
    }, location.origin);
  };
  window.parent.postMessage({type: 'linleework-ready'}, location.origin);
}
