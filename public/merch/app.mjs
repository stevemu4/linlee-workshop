import {importImage} from './import-image.mjs';
import {calculate,grades,ratioLabel,checkConfig,count,money,yuan,scopeText,skuLabel,approval,emptyPlan,newId} from './core.mjs';
import {preset} from './presets.mjs';
import {buildWorkbook} from './excel.mjs';
import {summaryImages} from './poster.mjs';
import {archive} from './zip.mjs';
import {openDraftStore} from './storage.mjs';
import {modal,editConfig,editSku} from './editors.mjs';
import {esc,field,icon,button,richBody,download,safeName} from './ui-kit.mjs';
const root=document.getElementById('root'), query=new URLSearchParams(location.search);
const embedded=window.parent!==window && query.get('workshop')==='1';
const account=query.get('account'),project=query.get('project'),scope=embedded?JSON.stringify([account,query.get('space'),project]):'standalone';
let drafts=[],active,db,tab='items',message='',feishu=null,toastTimer,working=false;
const tabs=[['items','大货明细'],['split','门店分配'],['approval','飞书确认']];
const localKey='linlee-merch-last:'+scope, revisionKey=()=>scope+':'+active.id+':'+active.rev;
function remember(key,value){try{localStorage.setItem(key,value);}catch{}}
function retrieve(key){try{return localStorage.getItem(key);}catch{return null;}}
function toast(v){const el=document.getElementById('toast');el.textContent=v;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.textContent='',3600);}
function setTheme(theme){document.documentElement.dataset.theme=theme==='dark'?'dark':'light';}
setTheme(retrieve('linleework-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
document.getElementById('theme').onclick=()=>{setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');remember('linleework-theme',document.documentElement.dataset.theme);};
if(embedded) {
  document.body.classList.add('embedded');
  window.addEventListener('message',e=>{if(e.origin===location.origin && e.source===parent && e.data?.type==='linleework-theme')setTheme(e.data.theme);});
  parent.postMessage({type:'linleework-merch-ready'},location.origin);
}
function upsert(record){drafts=[record,...drafts.filter(x=>x.id!==record.id)];active=record;remember(localKey,record.id);}
async function save(p,asNew=false) {
  const prior=asNew?0:active?.rev||0;
  let record={id:p.id,plan:p,rev:prior+1,updated:Date.now()};
  let persisted=false;
  if(db){
    try{record=await db.save(p,prior);persisted=true;message='';}
    catch(e){if(e.name==='RevisionConflict'){
      const copy={...p,id:newId(),name:p.name+'（本机副本）'};
      record=await db.save(copy,0);drafts=await db.list();message='另一窗口已更新原方案；本次修改已另存为副本。';persisted=true;
    }else{message='本次修改仅在当前页面，浏览器未能保存草稿。';}}
  }else message='当前浏览器无法保存草稿，关闭前请导出。';
  if(!persisted && db)record.rev=prior;
  upsert(record);render();
}
function stat(label,value,note,i,accent=false){return '<div class="stat '+(accent?'accent':'')+'"><div class="lead">'+icon(i)+esc(label)+'</div><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></div>';}
const previewPic=s=>s.image?'<img class="pic" src="'+esc(s.image)+'" alt="">':'<span class="pic none">'+icon('box')+'</span>';
const editBtn=id=>'<button type="button" class="mini" data-action="edit-item" data-id="'+esc(id)+'">编辑</button>';
function side(p,r){
  const list=r.valid?r.bundles.map((b,i)=>'<div class="grade-row"><div class="inline"><span class="grade-name"><span class="grade-key">'+b.grade+'</span>'+count(b.sites)+' 家</span><strong>'+yuan(b.cents)+'</strong></div><small>'+esc(ratioLabel(p))+' '+p.ratios[i]+'%</small></div>').join(''):'<p>完善铺货设置后显示分级结果。</p>';
  return '<aside class="side"><div class="row-head"><div><h3>分级套餐</h3><p>每家门店预计到店价</p></div></div><div class="grade-list">'+list+'</div><div class="info-foot">箱规按件／箱。主题店和单独定价的周边另列。</div></aside>';
}
function linesTable(p,r) {
  const sums=r.valid?r.totals:null, rows=r.valid?r.rows:p.items.map(sku=>({sku}));
  const body=rows.map(x=>{const s=x.sku;return '<tr><td class="namecell"><div class="sku">'+previewPic(s)+'<span><strong>'+esc(skuLabel(s))+'</strong><small>'+esc(scopeText(s))+' · '+(s.pack==null?'箱规待补':esc(s.pack)+'个／箱')+'</small></span></div></td><td>'+(r.valid?yuan(x.boxCents):'—')+'</td><td>'+(r.valid?count(x.shipped):'—')+'</td><td>'+count(s.single)+'</td><td>'+(r.valid?count(x.brandBoxes+x.otherBoxes):'—')+'</td><td class="num-strong">'+(r.valid?count(x.boxes):'—')+'</td><td>'+(r.valid?count(x.units):'—')+'</td><td class="action">'+editBtn(s.id)+'</td></tr>';}).join('');
  return '<div class="row-head"><div><h2>周边清单</h2><p>'+p.items.length+' 款周边 · 铺货、补货和申领按箱计</p></div>'+button('add-item','添加周边',{icon:'plus',cls:'small'})+'</div>'+
    (rows.length?'<div class="table-wrap"><table class="table"><thead><tr>'+['周边','单箱价','门店铺货','补货单链','部门领用','总箱数','总货量（个）',''].map((h,i)=>'<th class="'+(i===0?'left':'')+'">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody>'+(sums?'<tfoot><tr><td class="left">合计</td><td></td><td>'+count(rows.reduce((a,x)=>a+x.shipped,0))+'</td><td>'+count(rows.reduce((a,x)=>a+x.sku.single,0))+'</td><td>'+count(rows.reduce((a,x)=>a+x.brandBoxes+x.otherBoxes,0))+'</td><td>'+count(sums.boxes)+'</td><td>'+count(sums.units)+'</td><td></td></tr></tfoot>':'')+'</table></div>':'<div class="empty">从第一件周边开始，填写箱规和门店配比。</div>')+
    '<p class="tab-note">总箱数 = 门店铺货 + 补货单链 + 部门领用。点击「编辑」可设置商品图、分级配货、补贴和预算归属。</p>';
}
function splitPanel(p,r){
  if(!r.valid)return '<div class="empty">请先完善项目设置和周边清单。</div>';
  const grid=grades.map((g,i)=>'<th>'+g+'级／'+r.tiers[i]+'家</th>').join('');
  return '<div class="row-head"><div><h2>门店分配</h2><p>表内 S/A/B/C 数字为每家门店的箱数</p></div>'+button('config','调整店数',{icon:'settings',cls:'small'})+'</div><div class="table-wrap"><table class="table"><thead><tr><th class="left">周边</th>'+grid+'<th>专供铺货</th><th>覆盖店数</th><th>合计铺货</th><th></th></tr></thead><tbody>'+r.rows.map(x=>'<tr><td class="left">'+esc(skuLabel(x.sku))+'</td>'+grades.map((g,i)=>'<td>'+(x.sku.scope==='tier'?x.sku.boxes[i]:'—')+'</td>').join('')+'<td>'+(x.sku.scope==='tier'?'—':esc(scopeText(x.sku))+' × '+x.sku.perSite+'箱')+'</td><td>'+count(x.sites)+'</td><td class="num-strong">'+count(x.shipped)+'</td><td>'+editBtn(x.sku.id)+'</td></tr>').join('')+'</tbody></table></div><p class="tab-note">'+(p.mode==='manual'?'本项目使用手动确认的四级店数。':'按占比向下取整后，依小数余数从大到小补足门店；并列按 S、A、B、C 顺序。')+'主题店属于已上线门店。</p>';
}
function mixes(r) {
  if(!r.valid)return '';
  return r.rows.filter(x=>x.mix.lines.length).map(x=>'<div class="mix-output"><h3>'+esc(skuLabel(x.sku))+' · 混装拆款</h3><div class="table-wrap"><table class="table"><thead><tr><th class="left">款式</th><th>最低起订（个）</th><th>实际下单（个）</th><th>多放 1 件的箱数</th></tr></thead><tbody>'+x.mix.lines.map(l=>'<tr><td class="left">'+esc(l.name)+'</td><td>'+count(l.min)+'</td><td class="num-strong">'+count(l.quantity)+'</td><td>'+count(l.plusCases)+'</td></tr>').join('')+'</tbody></table></div><p class="tab-note">每箱每款先放 '+x.mix.base+' 件，余下 '+x.mix.extra+' 件分给不同款式。</p></div>').join('');
}
function approvalPanel(p,r){
  if(!r.valid)return '<div class="empty">完成铺货设置后会在这里生成领导确认话术。</div>';
  return '<div class="row-head"><div><h2>领导确认话术</h2><p>按当前方案生成，可连同大货表或配图发到飞书。</p></div>'+button('config','编辑称呼与补充',{cls:'small'})+'</div>'+
    '<div class="approval-text">'+richBody(approval(p,r))+'</div><div class="toolbar" style="margin-top:14px">'+button('copy','复制飞书话术',{icon:'copy',cls:'primary'})+button('poster','下载表格配图',{icon:'image'})+button('xlsx','导出 Excel',{icon:'file'})+(feishu?.enabled?button('send','发送到飞书群',{icon:'send'}):'')+'</div><p class="tab-note">'+(feishu?.enabled?'已连接群：'+esc(feishu.label)+'。发送前可再次核对。':'复制后粘贴到飞书聊天框，再选择要 @ 的人，附上大货表或配图。')+'</p>';
}
function render(){
  const p=active.plan,r=calculate(p),valid=r.valid;
  const labels=p.date?p.date+'　·　'+p.grade+'级　·　'+p.area:'设置项目后开始测算';
  root.innerHTML='<div class="page-head"><div><h1>周边大货测算</h1><p>'+esc(labels)+'</p></div><div class="actions">'+(embedded?button('image-import','识图填表',{icon:'image'}):'')+button('copy','复制飞书话术',{icon:'copy',disabled:!valid})+button('xlsx','导出 Excel',{icon:'file',cls:'primary',disabled:!valid})+'</div></div>'+
    '<div class="project-menu"><div class="inline"><label for="drafts">当前方案</label><select id="drafts">'+drafts.map(d=>'<option value="'+esc(d.id)+'" '+(d.id===active.id?'selected':'')+'>'+esc(d.plan.name || '未命名方案')+'</option>').join('')+'</select>'+button('new','新建',{icon:'plus',cls:'small'})+'</div><span class="save-state '+(message?'fail':'')+'">'+esc(message||(db?'已保存至本机':'仅本次会话'))+'</span></div>'+
    '<div class="stats">'+stat('预计上线门店',valid?count(r.stores)+' 家':'—',p.base!=null?p.base+' 家在营 × '+p.rate+'%':'填写在营门店及上线率','store')+
    stat('订货总箱数',valid?count(r.totals.boxes)+' 箱':'—',p.items.length+' 款周边','box')+stat('订货总货量',valid?count(r.totals.units)+' 个':'—','按各款箱规换算','stack')+
    stat('品牌占用预算',valid?yuan(r.totals.budgetCents):'—',valid?'申领 '+yuan(r.totals.brandCents)+' ＋ 补贴 '+yuan(r.totals.subsidyCents):'品牌申领与公司补贴','wallet',true)+'</div>'+
    '<div class="layout"><section class="board"><div class="split-row tabs"><div class="inline" role="group" aria-label="测算视图">'+tabs.map(([k,label])=>'<button type="button" data-action="tab" data-id="'+k+'" class="'+(k===tab?'active':'')+'" aria-pressed="'+(k===tab)+'">'+label+'</button>').join('')+'</div>'+button('config','项目设置',{icon:'settings',cls:'small'})+'</div><div class="panel-pad">'+(!valid?'<div class="msg">'+esc(r.errors.join('；'))+'</div>':'')+
    (tab==='split'?splitPanel(p,r)+mixes(r):tab==='approval'?approvalPanel(p,r):linesTable(p,r))+'</div></section>'+side(p,r)+'</div>';
  root.querySelector('#drafts').onchange=e=>{active=drafts.find(x=>x.id===e.target.value);if(!active)return;remember(localKey,active.id);message=db?'':'当前浏览器无法保存草稿。';render();};
}
async function copyText(text){
  try{if(navigator.clipboard?.write && window.ClipboardItem){await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob(['<div>'+richBody(text)+'</div>'],{type:'text/html'})})]);return true;}}catch{}
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true;}}catch{}
  const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();
  let ok=false;try{ok=document.execCommand('copy');}catch{}area.remove();return ok;
}
async function pictures(p,r,file){
  const blobs=await summaryImages(p,r);
  if(blobs.length===1){download(blobs[0],file+'-大货表配图.png');return;}
  const files=await Promise.all(blobs.map(async(b,i)=>['大货表-'+(i+1)+'.png',new Uint8Array(await b.arrayBuffer())]));
  download(archive(files,'application/zip'),file+'-大货表配图.zip');
}
function applyProject(plan){
  if(!embedded || !project)return;
  plan.name=query.get('name')||plan.name;
  plan.date=query.get('date')||plan.date;
  plan.grade=query.get('grade')||plan.grade;
}
function newDialog(){
  modal({title:'新建大货方案',ok:'创建方案',body:field('起始方案','source','blank',{choices:[['blank','空白方案'],['peach','鹅鸭杀 · 飞书确认示例'],['wow','魔兽 · Excel 大货表示例']]})+'<p class="help">鹅鸭杀示例采用审批截图的六款周边。魔兽示例采用大货表的 36 个／箱、75 箱单链。</p>',onSubmit:async f=>{
    const key=f.elements.source.value,p=preset(key);
    if(key==='blank')applyProject(p);
    tab='items';await save(p,true);if(key==='blank')setTimeout(()=>editConfig(active.plan,save),0);
  }});
}
const sendIds=new Map();
function requestId(){
  const k='merch-send:'+revisionKey();
  if(!sendIds.has(k)) {let id;try{id=sessionStorage.getItem(k);}catch{}id=id||newId();sendIds.set(k,id);try{sessionStorage.setItem(k,id);}catch{}}
  return sendIds.get(k);
}
function sendDialog(p,r){
  const id=requestId();
  modal({title:'发送到飞书群',ok:'确认发送',body:'<p>收件群：<b>'+esc(feishu.label)+'</b></p>'+(feishu.mentions?.length?'<p>提醒：'+esc(feishu.mentions.map(n=>'@'+n).join('　'))+'</p>':'')+'<p>将发送当前的领导确认话术和 Excel 大货表。</p><div class="approval-text">'+richBody(approval(p,r))+'</div>',onSubmit:async()=>{
    const payload=JSON.stringify({plan:p,requestId:id});if(new TextEncoder().encode(payload).length>1024*1024)throw Error('图片较多，超过工作坊单次发送的 1 MiB 限额。请复制话术并附上导出的 Excel。');
    const res=await fetch('/api/merch/feishu',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Workshop-Account':account},body:payload});
    const result=await res.json();if(!res.ok||!result.ok)throw Error(result.message||result.error||'发送未确认，请核对后重试');toast('话术和 Excel 已发送至 '+feishu.label);
  }});
}
root.onclick=async e=>{
  const btn=e.target.closest('[data-action]');if(!btn||working)return;
  const action=btn.dataset.action,id=btn.dataset.id,p=active.plan,r=calculate(p),file=safeName((p.date?p.date+'-':'')+p.name);
  try{
    if(action==='image-import'){
      const original=active;
      importImage(p,account,async next=>{
        if(active!==original)throw Error('当前方案已切换，请重新识别');
        await save(next);
      });
      return;
    }
    if(action==='new'){newDialog();return;}
    if(action==='config'){editConfig(p,save);return;}
    if(action==='tab'){tab=id;render();return;}
    if(action==='add-item'||action==='edit-item'){
      const stores=checkConfig(p).length?Infinity:Math.floor(p.base*Math.round(p.rate*100)/10000);
      editSku(p.items.find(x=>x.id===id),stores,async s=>{const list=p.items.some(x=>x.id===s.id)?p.items.map(x=>x.id===s.id?s:x):[...p.items,s];await save({...p,items:list});},async key=>save({...p,items:p.items.filter(x=>x.id!==key)}));return;
    }
    if(!r.valid){toast(r.errors[0]);return;}
    working=true;btn.disabled=true;
    if(action==='xlsx'){download(buildWorkbook(p,r),file+'-周边大货表.xlsx');toast('已生成 Excel 大货表');}
    if(action==='poster'){await pictures(p,r,file);toast('已生成大货表配图');}
    if(action==='copy'){
      const text=approval(p,r);
      if(await copyText(text))toast('话术已复制，可以粘贴到飞书');
      else modal({title:'复制确认话术',ok:null,closeLabel:'完成',body:'<p>浏览器未开放剪贴板，请复制下方已选中的话术。</p><textarea class="readonly-text" readonly>'+esc(text)+'</textarea>',onReady:f=>{const a=f.querySelector('textarea');a.focus();a.select();}});
    }
    if(action==='send'&&feishu?.enabled)sendDialog(p,r);
  }catch(error){toast(error.message||'操作失败');}finally{working=false;if(btn.isConnected)btn.disabled=false;}
};
async function boot(){
  if(location.protocol !== 'file:'){
    if(!embedded || !account){root.textContent='请从工作坊工具栏打开「周边大货」。';return;}
    const session=await fetch('/api/auth/session',{cache:'no-store',credentials:'same-origin'});
    if(!session.ok || (await session.json()).user?.id!==account){
      root.textContent='工作坊账号已变化，请刷新工作坊后重新进入。';return;
    }
  }
  try{db=await openDraftStore(scope);drafts=await db.list();}catch{db=null;}
  const match=drafts.find(d=>d.id===retrieve(localKey))||drafts[0];
  if(match){active=match;render();}
  else{let first=embedded?emptyPlan(query.get('name')||'新周边项目'):preset('peach');
    applyProject(first);
    await save(first,true);}
  if(embedded){try{const res=await fetch('/api/merch/feishu',{credentials:'same-origin',headers:{Accept:'application/json','X-Workshop-Account':account}});if(res.ok&&res.headers.get('content-type')?.includes('application/json')){feishu=await res.json();if(tab==='approval')render();}}catch{}}
}
boot().catch(error=>{root.textContent='无法打开大货草稿：'+error.message;});
