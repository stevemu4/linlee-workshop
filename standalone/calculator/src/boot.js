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
