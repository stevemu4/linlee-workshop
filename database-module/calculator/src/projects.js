/* ===== projects.js：项目 = 目标参数 + 原料数据，按固定 id 保存在浏览器 =====
   改名只改 name；切换、新建、删除都按 id。写入时只替换当前项目，不覆盖其他标签页保存的其他项目。 */
const PROJ_KEY='linlee-projects-v3',PROJ_LAST_KEY='linlee-active-project';
const PROJ={projects:[],activeId:null};
const M=matBlank();
let projTimer=null,projLastJSON='',projSaveFailed=false,projConflict=null,projDeleteArmed=false;
const projNow=()=>new Date().toISOString();
const projId=()=>cloudProject?.id||globalThis.crypto?.randomUUID?.()||'p-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
const projActive=()=>PROJ.projects.find(p=>p.id===PROJ.activeId)||null;
function projDefaultTarget(){return {name:'',level:'未分级',tag:'纯产品',N:7,stores:NETWORK_STORES,rate:100,price:null,adj:100,scale:true,back:'',method:'sku',sel:[],weights:{},benchPrices:{},adjustReason:'',submitted:null,submissionReason:'',launch:'',products:[],weekdayAdj:true,fullSell:true,doc:null}}
function sanitizeProducts(list){
  const str=(x,max)=>x==null?'':String(x).slice(0,max);
  return Array.isArray(list)?list.filter(x=>x&&typeof x==='object').slice(0,30).map(x=>({name:str(x.name,40)||'产品',ref:str(x.ref,300),price:Number.isFinite(x.price)&&x.price>0?x.price:null,anchor:str(x.anchor,300),extra:Array.isArray(x.extra)?x.extra.filter(k=>typeof k==='string').slice(0,6).map(k=>k.slice(0,300)):[]})):[];
}
function projSanitizeTarget(t){
  const d=projDefaultTarget();if(!t||typeof t!=='object')return d;
  const str=(x,max=2000)=>x==null?'':String(x).slice(0,max),num=(x,fb)=>x===null?NaN:Number.isFinite(x)?x:fb;
  const posMap=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.entries(o).filter(([,v])=>Number.isFinite(v)&&v>0).slice(0,100)):{};
  return {name:str(t.name,200),level:LEVELS.includes(t.level)?t.level:d.level,tag:TAGS.includes(t.tag)?t.tag:d.tag,N:num(t.N,d.N),stores:num(t.stores,d.stores),rate:num(t.rate,d.rate),price:Number.isFinite(t.price)?t.price:null,adj:num(t.adj,d.adj),scale:typeof t.scale==='boolean'?t.scale:true,
    back:str(t.back,300),method:storedMethod(t.method),sel:Array.isArray(t.sel)?t.sel.filter(x=>typeof x==='string').slice(0,100):[],
    weights:posMap(t.weights),benchPrices:posMap(t.benchPrices),adjustReason:str(t.adjustReason),submitted:Number.isFinite(t.submitted)?t.submitted:null,submissionReason:str(t.submissionReason),launch:str(t.launch,10),products:sanitizeProducts(t.products),weekdayAdj:t.weekdayAdj!==false,fullSell:t.fullSell===true,doc:docSanitize(t.doc)};
}
function projSanitize(p){
  if(!p||typeof p!=='object'||typeof p.id!=='string'||!p.id||p.id.length>100)return null;
  const target=projSanitizeTarget(p.target),ts=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?x:projNow();
  return {id:p.id,name:target.name,createdAt:ts(p.createdAt),updatedAt:ts(p.updatedAt),note:typeof p.note==='string'?p.note.slice(0,500):'',target,materials:matSanitize(p.materials),documents:typeof fsSanitizeSources==='function'?fsSanitizeSources(p.documents):[]};
}
function projReadStore(){
  try{const raw=LS.getItem(PROJ_KEY);if(raw===null)return null;const v=JSON.parse(raw);
    if(v?.format==='linlee-projects'&&Array.isArray(v.projects)){const seen=new Set();return v.projects.map(projSanitize).filter(p=>p&&!seen.has(p.id)&&seen.add(p.id))}}catch(e){}
  return [];
}
// 首次升级写入前保留原始项目和全局记录，旧库存辅助字段不因新版清洗而无法恢复。
const PROJ_UPGRADE_KEY='linlee-before-v2-upgrade';
function projBackupBeforeUpgrade(){
  const raw=LS.getItem(PROJ_KEY);
  if(raw===null||LS.getItem(PROJ_UPGRADE_KEY)!==null)return;
  const parsed=JSON.parse(raw);
  if(!Array.isArray(parsed.projects)||!parsed.projects.some(p=>p.materials?.version!==4))return;
  LS.setItem(PROJ_UPGRADE_KEY,JSON.stringify({format:'linlee-upgrade-originals',savedAt:projNow(),projectsRaw:raw,toolRaw:LS.getItem('linlee-target-tool-v1')}));
}
function projWriteStore(list){try{projBackupBeforeUpgrade();LS.setItem(PROJ_KEY,JSON.stringify({format:'linlee-projects',version:3,projects:list}));return true}catch(e){return false}}
function projState(){
  return {target:{name:S.name,level:S.level,tag:S.tag,N:S.N,stores:S.stores,rate:S.rate,price:S.price,adj:S.adj,scale:S.scale,back:S.back,method:S.method,sel:[...S.sel],weights:{...S.weights},benchPrices:{...S.benchPrices},adjustReason:S.adjustReason,submitted:S.submitted,submissionReason:S.submissionReason,launch:S.launch,products:S.products.map(x=>({...x,extra:[...(x.extra||[])]})),weekdayAdj:S.weekdayAdj!==false,fullSell:S.fullSell!==false,doc:JSON.parse(JSON.stringify(S.doc||{}))},materials:JSON.parse(JSON.stringify(M)),documents:fsSanitizeSources(projActive()?.documents)};
}
function projAdopt(stored){const me=projActive();PROJ.projects=[...stored.filter(x=>x.id!==PROJ.activeId),...(me?[me]:[])]}
function projSetSaveStatus(text,bad=false){const el=$('#projSave');el.textContent=text;el.classList.toggle('bad',bad)}
function projApply(p,message){
  fsClear();fsStatus('');$('#fsPanel').hidden=true;docResetTransient();
  if(typeof ocrClear==='function')ocrClear('');
  PROJ.activeId=p.id;projConflict=null;submitOpen=false;$('#projConflict').hidden=true;
  try{LS.setItem(PROJ_LAST_KEY,p.id);if(!cloudProject)sessionStorage.setItem(PROJ_LAST_KEY,p.id)}catch(e){}
  const t=p.target;
  Object.assign(S,{name:t.name,level:t.level,tag:t.tag,N:t.N,stores:t.stores,rate:t.rate,price:t.price,adj:t.adj,scale:t.scale,back:t.back,method:recalcMethod(t.method),sel:new Set(t.sel.filter(id=>DATA.some(x=>x.id===id))),weights:{...t.weights},benchPrices:{...t.benchPrices},adjustReason:t.adjustReason,submitted:t.submitted,submissionReason:t.submissionReason,launch:t.launch,products:(t.products||[]).map(x=>({...x,extra:[...(x.extra||[])]})),weekdayAdj:t.weekdayAdj!==false,fullSell:t.fullSell!==false,doc:docSanitize(t.doc),fLevel:'',fTag:'',fYear:'',search:''});
  if(S.back&&!DATA.some(x=>x.id===S.back))S.back='';
  Object.keys(M).forEach(k=>delete M[k]);Object.assign(M,matSanitize(p.materials));
  chartColors.clear();
  projLastJSON=JSON.stringify(projState());
  const missing=t.sel.filter(id=>!DATA.some(x=>x.id===id));
  closeHome();renderAll();
  if(!$('#tab-materials').hidden)renderMaterials();
  if(message)matStatus(message);
  if(t.method!==S.method)toast('这个项目原用「'+methodName(t.method)+'」，现按衰减曲线重算。');
  else if(missing.length)toast(`对标库里找不到 ${missing.length} 个之前选的对标，已去掉。`);
  projSetSaveStatus(LS.memory?'浏览器不让保存，关掉页面就没了':projSaveFailed?'上次没保存成功，先备份':'已打开',LS.memory||projSaveFailed);
}
function projSchedule(){clearTimeout(projTimer);projTimer=setTimeout(projFlush,400)}
function projFlush(){
  clearTimeout(projTimer);const me=projActive();if(!me)return true;if(projConflict)return false;
  const state=projState(),json=JSON.stringify(state);
  if(json===projLastJSON&&!projSaveFailed)return true;
  const stored=projReadStore()||[],theirs=stored.find(x=>x.id===me.id);
  if(theirs&&theirs.updatedAt>me.updatedAt){projShowConflict(theirs);return false}
  const next={...me,name:state.target.name,target:projSanitizeTarget(state.target),materials:state.materials,documents:state.documents,updatedAt:projNow(),note:''};
  const merged=[...stored.filter(x=>x.id!==me.id),next];
  if(!projWriteStore(merged)){projSaveFailed=true;projSetSaveStatus('没能保存（浏览器空间满了？）先去「记录」备份',true);return false}
  projSaveFailed=false;PROJ.projects=merged;projLastJSON=json;
  if(LS.memory){projSetSaveStatus('浏览器不让保存，关掉页面就没了',true);return true}
  projSetSaveStatus('已保存 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}));return true;
}
function projShowConflict(theirs){
  projConflict=theirs;const box=$('#projConflict');box.hidden=false;
  box.innerHTML=`这个项目在另一个标签页改过了（${esc(new Date(theirs.updatedAt).toLocaleTimeString('zh-CN',{hour12:false}))}），这里的修改先不保存。 <button class="btn sm" id="projTakeTheirs">用那边的版本</button> <button class="btn sm" id="projKeepMine">用这里的覆盖</button>`;
  $('#projTakeTheirs').onclick=()=>{const t=projConflict;projConflict=null;PROJ.projects=PROJ.projects.map(p=>p.id===t.id?t:p);projApply(t,'已换成另一个标签页的版本')};
  $('#projKeepMine').onclick=()=>{const me=projActive();me.updatedAt=projConflict.updatedAt;projConflict=null;box.hidden=true;projSaveFailed=true;projFlush()};
  projSetSaveStatus('暂停保存：另一个标签页改了这个项目',true);
}
function projSwitch(id,message){
  if(!projFlush()){toast('先处理保存失败或版本冲突');return false}
  if(id===PROJ.activeId){closeHome();return true}
  const stored=projReadStore()||[],p=stored.find(x=>x.id===id)||PROJ.projects.find(x=>x.id===id);if(!p)return false;
  projAdopt(stored);if(!PROJ.projects.some(x=>x.id===p.id))PROJ.projects.push(p);
  projApply(p,message);return true;
}
function projInsert(p){
  const stored=projReadStore()||[],merged=[...stored.filter(x=>x.id!==p.id),p];
  if(!projWriteStore(merged)){projSaveFailed=true;projSetSaveStatus('新项目没能保存，先备份',true);return false}
  projAdopt(merged);return true;
}
function projCreate({name,level,tag,launch}){
  const now=projNow(),t=projDefaultTarget();
  Object.assign(t,{name:name||'',level:LEVELS.includes(level)?level:'未分级',tag:TAGS.includes(tag)?tag:'纯产品',launch:normDate(launch)||''});
  return {id:projId(),name:t.name,createdAt:now,updatedAt:now,note:'',target:t,materials:matBlank()};
}
function projClearActive(){
  fsClear();fsStatus('');$('#fsPanel').hidden=true;docResetTransient();
  clearTimeout(projTimer);PROJ.activeId=null;projConflict=null;$('#projConflict').hidden=true;
  Object.assign(S,projDefaultTarget(),{sel:new Set()});Object.keys(M).forEach(k=>delete M[k]);Object.assign(M,matBlank());
  projLastJSON='';chartColors.clear();
}

/* ---------- 新建 / 编辑表单 ---------- */
function projFormHTML(pre,v,mode){
  const radios=(name,list,cur,cls)=>`<div class="choice ${cls}" role="radiogroup">${list.map(x=>`<label><input type="radio" name="${pre}${name}" value="${x}" ${x===cur?'checked':''}><span>${x}</span></label>`).join('')}</div>`;
  return `${mode==='edit'?'<h2 id="editTitle" style="font-size:17px">编辑项目</h2>':''}
    <label><span class="lbl">项目名称</span><input class="inp" id="${pre}Name" maxlength="200" placeholder="例如 12月草莓联名" autocomplete="off" value="${esc(v.name)}"></label>
    <div><span class="lbl">级别</span>${radios('Level',['S','A','B'],v.level,'lvl')}</div>
    <div><span class="lbl">类型</span>${radios('Tag',TAGS,v.tag,'')}</div>
    <label><span class="lbl">上线日期</span><span class="date-field"><input id="${pre}Launch" class="inp" type="text" placeholder="YYYY-MM-DD，可以先空着" autocomplete="off" data-calendar value="${esc(v.launch)}"><button type="button" class="date-toggle" data-date-for="${pre}Launch" aria-label="选择上线日期"></button></span></label>
    <p class="perr" id="${pre}Err" role="alert"></p>
    ${mode==='edit'?`<div class="dlg-foot"><button class="btn ghost" type="button" id="projDelete">删除项目</button><span style="display:flex;gap:8px"><button class="btn" type="button" id="editCancel">取消</button><button class="btn pri" type="submit">保存</button></span></div>`
      :`<button class="btn pri" type="submit">创建项目，推荐对标</button><p class="sub" style="margin:-6px 0 0">会按级别、类型和上线月份先推荐 3 个对标，可以再改。</p>`}`;
}
function projReadForm(pre){
  const name=$(`#${pre}Name`).value.trim(),level=document.querySelector(`input[name="${pre}Level"]:checked`)?.value,tag=document.querySelector(`input[name="${pre}Tag"]:checked`)?.value,launchRaw=$(`#${pre}Launch`).value.trim();
  const err=$(`#${pre}Err`);
  if(!name){err.textContent='先起个项目名。';$(`#${pre}Name`).focus();return null}
  if(!level){err.textContent='选一下级别，推荐对标要用。';return null}
  if(launchRaw&&!parseDate(launchRaw)){err.textContent='上线日期不对，按 2026-12-10 这样填，或者先空着。';return null}
  err.textContent='';return {name,level,tag:tag||'纯产品',launch:normDate(launchRaw)||''};
}
// 从项目看板带过来的级别、类型、上线日直接填好，用户只需确认（系统知道的不再让人重填）
function renderCreateForm(){const h=cloudProject?.hint||{};$('#createForm').innerHTML=projFormHTML('c',{name:cloudProject?.name||'',level:['S','A','B'].includes(h.level)?h.level:'',tag:typeof h.tag==='string'&&h.tag?h.tag:'纯产品',launch:/^\d{4}-\d{2}-\d{2}$/.test(h.launch||'')?h.launch:''},'create');Calendar.bind($('#cLaunch'))}
$('#createForm').addEventListener('submit',e=>{
  e.preventDefault();const v=projReadForm('c');if(!v)return;
  if(!projFlush()){$('#cErr').textContent='当前项目没保存成功，先回去处理。';return}
  const p=projCreate(v);
  if(!projInsert(p)){$('#cErr').textContent='浏览器没能保存新项目，检查一下存储空间。';return}
  projApply(p);
  const n=applyRecommendations(true);renderAll();showTab('calc');projSchedule();
  toast(n?`已按 ${v.level} 级、${v.tag}推荐 ${n} 个对标，可以再改`:'项目已创建，在左边选对标');
});
function openEdit(){
  if(!projActive())return;projDeleteArmed=false;
  $('#editForm').innerHTML=projFormHTML('e',{name:S.name,level:S.level,tag:S.tag,launch:S.launch},'edit');
  Calendar.bind($('#eLaunch'));
  $('#editCancel').onclick=()=>{Calendar.close();$('#editDialog').close()};
  $('#projDelete').onclick=()=>{
    if(!projDeleteArmed){projDeleteArmed=true;$('#projDelete').textContent='再点一次确认删除';$('#projDelete').classList.add('risk');return}
    const me=projActive(),stored=(projReadStore()||[]).filter(x=>x.id!==me.id);
    if(!projWriteStore(stored)){$('#eErr').textContent='删除没能写入浏览器。';return}
    $('#editDialog').close();PROJ.projects=stored;projClearActive();showHome();toast(`已删除「${me.name||'未命名项目'}」`);
  };
  $('#editDialog').showModal();$('#eName').focus();
}
$('#editForm').addEventListener('submit',e=>{
  e.preventDefault();const v=projReadForm('e');if(!v)return;
  Object.assign(S,v);Calendar.close();$('#editDialog').close();renderAll();projSchedule();
  if(!$('#tab-materials').hidden)renderMaterials();
});
$('#projEdit').onclick=openEdit;
$('#stripName').addEventListener('click',openEdit);

/* ---------- 项目首页 ---------- */
function closeHome(){$('#home').hidden=true;renderStrip();showTab(currentTab==='home'?'calc':currentTab)}
function showHome(){
  if(!projFlush()){toast('先处理保存失败或版本冲突');return false}
  fsClear();$('#fsPanel').hidden=true;
  projAdopt(projReadStore()||[]);
  renderCreateForm();
  const list=[...PROJ.projects].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  $('#homeList').innerHTML=list.length?list.map(p=>{const t=p.target,lt=launchText(t.launch);return `<button type="button" class="popen${p.id===PROJ.activeId?' on':''}" data-open="${esc(p.id)}"><span class="lv ${lvCls(t.level)}">${esc(lvText(t.level))}</span><b>${esc(p.name||'未命名项目')}</b><span class="when">${esc(new Date(p.updatedAt).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'}))}</span><small>${esc(t.tag)}，${esc(lt.date)}${lt.count?'（'+esc(lt.count)+'）':''}，${t.sel.length} 个对标，${p.materials.recipe.length} 行配方</small></button>`}).join(''):'<p class="empty"><b>还没有项目</b>在左边建第一个。</p>';
  $('#homeBack').hidden=!projActive();
  $('#home').hidden=false;$('#strip').hidden=true;
  $$('section[id^="tab-"]').forEach(s=>s.hidden=true);$$('.tab').forEach(t=>t.setAttribute('aria-selected','false'));
  window.scrollTo(0,0);return true;
}
$('#projHomeBtn').onclick=showHome;
$('#homeBack').onclick=closeHome;
$('#homeRestore').onclick=()=>{$('#home').hidden=true;showTab('records')};
$('#homeList').addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b&&projSwitch(b.dataset.open))showTab('calc')});

// 所有编辑都触发自动保存
['input','change','click'].forEach(type=>document.addEventListener(type,e=>{
  if(e.target.closest?.('#strip,#projConflict,#home,#ocr,.tabs,#editDialog,.date-pop'))return;
  if(type==='click'&&!e.target.closest?.('button,label'))return;
  projSchedule();
}));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')projFlush()});
window.addEventListener('pagehide',()=>projFlush());
window.addEventListener('storage',e=>{
  if(cloudProject||e.key!==(typeof scratchStorage!=='undefined' && scratchStorage?scratchStorage.storageKey(PROJ_KEY):PROJ_KEY))return;
  const stored=projReadStore()||[],me=projActive();projAdopt(stored);
  const theirs=me&&stored.find(x=>x.id===me.id);
  if(theirs&&theirs.updatedAt>me.updatedAt){
    if(JSON.stringify(projState())===projLastJSON){PROJ.projects=PROJ.projects.map(p=>p.id===theirs.id?theirs:p);projApply(theirs,'已同步另一个标签页的修改')}
    else projShowConflict(theirs);
  }
});
function projectsBoot(){
  let list=projReadStore()||[];
  PROJ.projects=list;
  let want=cloudProject?.id;try{if(!want)want=sessionStorage.getItem(PROJ_LAST_KEY)}catch(e){}if(!want)want=LS.getItem(PROJ_LAST_KEY);
  const active=list.find(p=>p.id===want)||[...list].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
  if(active){projApply(active);showTab('calc')}
  else if(typeof scratchStorage!=='undefined' && scratchStorage){
    const draft=projCreate({name:'测算草稿'});
    PROJ.projects=[draft];projApply(draft);showTab('calc');
    if(!projInsert(draft))toast('草稿暂时无法保存，请在离开前备份。');
  }else{projClearActive();showHome()}
  if(LS.memory)projSetSaveStatus('浏览器不让保存，关掉页面就没了',true);
}
// 备份要带上本页还没写进存储的修改
function projBackupProjects(){
  const list=new Map([...PROJ.projects,...(projReadStore()||[])].map(p=>[p.id,p]));
  const me=projActive();if(me){const s=projState();list.set(me.id,{...me,name:s.target.name,...s,updatedAt:projNow()})}
  return [...list.values()];
}
