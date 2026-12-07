import {importedStores,grades,checkConfig,checkItem,distribute,newItem} from './core.mjs';
import {esc,field,button,photoThumbnail} from './ui-kit.mjs';
const number=(label,name,val,opts={})=>field(label,name,val,{kind:'number',min:0,step:1,...opts});
const options=(label,name,val,choices,span='')=>field(label,name,val,{choices,span});
const n=(form,k)=>{const v=form.elements.namedItem(k).value.trim();return v===''?null:Number(v);};
const t=(form,k)=>form.elements.namedItem(k).value.trim();
export function modal({title,body,ok='保存',onSubmit,onReady,extra='',closeLabel='取消'}) {
  const d=document.getElementById('dialog');
  if(d.open)d.close();
  d.innerHTML='<form novalidate><div class="modal-head"><h2 id="modal-title">'+esc(title)+'</h2><button class="icon-btn" type="button" data-close aria-label="关闭">×</button></div><div class="modal-body"><div class="error-box" role="alert"></div>'+body+'</div><div class="modal-foot">'+extra+'<button type="button" class="btn" data-close>'+esc(closeLabel)+'</button>'+(ok?'<button type="submit" class="btn primary">'+esc(ok)+'</button>':'')+'</div></form>';
  const f=d.querySelector('form'), err=f.querySelector('.error-box'), showError=e=>{err.textContent=Array.isArray(e)?e.join('\n'):e.message||String(e);f.querySelector('.modal-body').scrollTop=0;};
  f.querySelectorAll('[data-close]').forEach(x=>x.onclick=()=>d.close());
  f.onsubmit=async e=>{e.preventDefault();if(!onSubmit||f.dataset.busy)return;f.dataset.busy='1';const submit=f.querySelector('[type=submit]');if(submit)submit.disabled=true;
    try{const invalid=await onSubmit(f);if(invalid?.length){showError(invalid);return;}d.close();}
    catch(error){showError(error);}finally{delete f.dataset.busy;if(submit)submit.disabled=false;}};
  d.showModal();if(onReady)onReady(f,d,showError);return d;
}
const regions = ['香港', '大陆'];

function areaField(area) {
  const normalized = String(area || '').normalize('NFKC').replace(/\s+/g,'')
    .replace(/中國|中国/g,'').replace(/大陸|内地|內地/g,'大陆').replace(/門店|门店/g,'');
  let selected = [];
  if (/^(?:仅|僅)?大陆(?:[,，]?(?:不含|不包括|不包含)香港)?$/.test(normalized)) selected = ['大陆'];
  else if (/^(?:仅|僅)?香港(?:[,，]?(?:不含|不包括|不包含)大陆)?$/.test(normalized)) selected = ['香港'];
  else if (/^(大陆[+、,，/和及与&]香港|香港[+、,，/和及与&]大陆)$/.test(normalized)) selected = regions;

  const choices = regions.map(region => '<label><input type="checkbox" name="areaRegion" value="' + region + '"' +
    (selected.includes(region) ? ' checked' : '') + '>' + region + '</label>').join('');
  const prior = area && !selected.length ? '<small>原铺货范围：' + esc(area) + '。请选择对应地区。</small>' : '';
  return '<fieldset class="field span2 area-field"><legend>铺货范围</legend><div class="area-choices">' + choices + '</div>' + prior + '</fieldset>';
}

export function editConfig(original,save) {
  const p=structuredClone(original);
  const ratios=grades.map((g,i)=>number(g+'级占比（%）','ratio'+i,p.ratios[i],{max:100,step:.01})).join('');
  const manual=grades.map((g,i)=>number(g+'级门店（家）','count'+i,p.counts[i])).join('');
  const body='<div class="grid">'+field('项目名称','name',p.name,{span:'span2'})+field('上线日期','date',p.date,{kind:'date'})+
    options('项目级别','grade',p.grade,[...new Set(['S','A','B','C','其他',p.grade])].map(x=>[x,x+'级']).map(([v,l])=>[v,v==='其他'?v:l]))+
    areaField(p.area)+options('Excel 版式','layout',p.layout,[['peach','桃子版（表头从 A 列起）'],['wow','魔兽版（分级表从 B 列起）']],'span2')+'</div>'+
    '<h3>参与门店</h3>'+(p.storeSource?'<p class="help">'+esc(importedStores(p))+'</p>':'')+'<div class="grid">'+number('在营门店（家）','base',p.base)+number('上线率（%）','rate',p.rate,{max:100,step:.01})+
    number('其中主题店（家）','themes',p.themes)+options('等级店数','mode',p.mode,[['ratio','按占比自动分配'],['manual','手动指定店数']])+
    ratios+'</div><div class="grid" data-manual>'+manual+'</div><p class="help" data-estimate></p>'+
    '<h3>领导确认话术</h3><div class="grid">'+field('开头称呼','greeting',p.greeting,{span:'full'})+field('补充说明（选填）','note',p.note,{kind:'textarea',span:'full'})+'</div>';
  modal({title:'项目与铺货设置',body,ok:'保存项目设置',onReady:f=>{
    const refresh=()=>{const base=n(f,'base'),rate=n(f,'rate'),rs=grades.map((_,i)=>n(f,'ratio'+i)),isManual=t(f,'mode')==='manual';
      const predicted=Math.floor(base*Math.round(rate*100)/10000);
      let text='上线店数按在营门店 × 上线率向下取整。';f.querySelector('[data-manual]').hidden=!isManual;
      if(base!=null&&rate!=null&&rate>=0&&rate<=100&&base>=0){text='预计上线 '+predicted+' 家。';
        if(isManual)text+='手动四级店数须合计 '+predicted+' 家，以上占比用于说明在营结构。';
        else if(rs.every(x=>x!=null&&x>=0)&&rs.reduce((a,b)=>a+Math.round(b*100),0)===10000)text+='预计 S/A/B/C 分别为 '+distribute(predicted,rs).join(' / ')+' 家。';
        else text+='四级占比须合计 100%。';}
      f.querySelector('[data-estimate]').textContent=text;};f.addEventListener('input',refresh);refresh();
  },onSubmit:async f=>{
    const selected = new FormData(f).getAll('areaRegion');
    if (!selected.length) return ['请至少勾选一个铺货地区'];
    p.area = selected.length === 2 ? '香港和大陆门店' : '仅' + selected[0] + '门店';
    for(const k of ['name','date','grade','layout','mode','greeting','note'])p[k]=t(f,k);
    for(const k of ['base','rate','themes'])p[k]=n(f,k);
    p.ratios=grades.map((_,i)=>n(f,'ratio'+i));p.counts=grades.map((_,i)=>n(f,'count'+i)??0);
    const errors=checkConfig(p);if(errors.length)return errors;await save(p);
  }});
}
const claimLine=c=>'<div class="claimline"><input aria-label="申领部门" data-dept value="'+esc(c.dept)+'" placeholder="部门名称"><input type="number" step="1" min="0" aria-label="申领箱数" data-boxes value="'+esc(c.boxes)+'"><select aria-label="申领预算归属" data-brand><option value="yes" '+(c.brand?'selected':'')+'>品牌预算</option><option value="no" '+(!c.brand?'selected':'')+'>其他部门</option></select><button class="mini" type="button" data-remove-claim aria-label="移除此项申领">移除</button></div>';
const variantLine=(v,selected)=>'<div class="claimline variantline"><input aria-label="款式名" data-vname value="'+esc(v.name)+'" placeholder="款式名称"><input type="number" step="1" min="0" aria-label="最低起订件数" data-min value="'+esc(v.min)+'"><label class="checks"><input name="preferred" type="radio" '+(selected?'checked':'')+'>余量优先</label><button class="mini" type="button" data-remove-variant>移除</button></div>';
export function editSku(original,stores,save,remove) {
  const s=structuredClone(original||newItem());
  const scopeOptions=[['tier','按 S/A/B/C 等级'],['theme','主题门店专供'],['custom','指定门店专供']];
  const body='<div class="grid">'+field('周边全名','name',s.name,{span:'span2'})+field('话术简称（选填）','short',s.short)+options('价格定位','band',s.band,[['低','低'],['中','中'],['高','高']])+
    number('箱规（个／箱）','pack',s.pack,{min:1})+number('到仓单价（元／个）','cost',s.cost,{step:'any'})+options('到店定价','priceMode',s.priceMode,[['fixed','指定单价'],['margin','按毛利率倒推'],['pending','售价待定']])+
    '<div data-price-fixed>'+number('到店单价（元／个）','sale',s.sale,{step:'any'})+'</div><div data-price-margin>'+number('毛利率（%）','margin',s.margin,{max:99.99,step:.01})+'</div>'+number('大货汇总成本（选填，元／个）','factoryCost',s.factoryCost,{step:'any',span:'span2'})+'</div>'+
    '<h3>门店铺货</h3><div class="grid">'+options('适用门店','scope',s.scope,scopeOptions,'span2')+number('补货单链（箱）','single',s.single)+'</div><div data-tier><div class="grid">'+grades.map((g,i)=>number(g+'级每店（箱）','box'+i,s.boxes[i])).join('')+'</div><label class="checks"><input name="inBundle" type="checkbox" '+(s.inBundle?'checked':'')+'>计入等级套餐售价及话术</label></div>'+
    '<div class="grid" data-special><div data-custom>'+field('指定门店名称','siteLabel',s.siteLabel)+'</div><div data-custom>'+number('指定门店（家）','sites',s.sites)+'</div>'+number('每店箱数','perSite',s.perSite)+'</div>'+
    '<h3>部门申领</h3><div class="claims">'+s.claims.map(claimLine).join('')+'</div><button class="mini" type="button" data-add-claim>＋ 添加申领部门</button>'+
    '<h3>公司补贴</h3><div class="grid">'+options('补贴方式','subsidy',s.subsidy,[['none','无补贴'],['unit','按件定额补贴'],['full','到店价全额补贴']])+
    '<div data-unit>'+number('每件补贴（元）','subsidyUnit',s.subsidyUnit,{step:'any'})+'</div><div data-qty class="field span2">'+number('补贴件数（留空随门店铺货）','subsidyQty',s.subsidyQty)+'</div></div>'+
    '<details class="mix-edit" '+((s.variants||[]).length?'open':'')+'><summary>多款混装及最低起订量（选填）</summary><p class="help">每箱各款相差最多 1 件。填各款最低件数，剩余优先分给选中款，满额后按列表次序分配。</p><div class="claims variants">'+(s.variants||[]).map((v,i)=>variantLine(v,i===s.preferred)).join('')+'</div><button class="mini" type="button" data-add-variant>＋ 添加款式</button></details>'+
    '<h3>商品图与备注</h3><div class="photo-editor"><span data-thumb></span><label class="btn small">选择图片<input hidden type="file" accept="image/png,image/jpeg,image/webp" data-file></label><button class="mini" type="button" data-clear-photo>移除图片</button></div>'+field('备注（选填）','note',s.note,{kind:'textarea',span:'full'});
  let upload=null;
  modal({title:original?'编辑周边':'添加周边',body,ok:'保存周边',extra:original?button('delete','删除周边',{cls:'danger'}):'',
    onReady:(f,d,showError)=>{
      const show=(sel,on)=>f.querySelectorAll(sel).forEach(el=>el.hidden=!on);
      const sync=()=>{const scope=t(f,'scope'),pm=t(f,'priceMode'),sub=t(f,'subsidy');
        show('[data-price-fixed]',pm==='fixed');show('[data-price-margin]',pm==='margin');show('[data-tier]',scope==='tier');show('[data-special]',scope!=='tier');show('[data-custom]',scope==='custom');show('[data-unit]',sub==='unit');show('[data-qty]',sub!=='none');};
      f.addEventListener('change',sync);sync();
      const thumb=()=>{const node=f.querySelector('[data-thumb]');node.replaceChildren();if(s.image){const img=new Image();img.src=s.image;img.alt='当前周边图';node.append(img);}f.querySelector('[data-clear-photo]').hidden=!s.image;};thumb();
      f.querySelector('[data-file]').onchange=e=>{const file=e.target.files[0];if(!file)return;
        upload=photoThumbnail(file).then(data=>{s.image=data;thumb();}).catch(error=>{showError(error);}).finally(()=>upload=null);};
      f.querySelector('[data-clear-photo]').onclick=()=>{s.image='';thumb();};
      f.querySelector('[data-add-claim]').onclick=()=>f.querySelector('.claims').insertAdjacentHTML('beforeend',claimLine({dept:'',boxes:1,brand:true}));
      f.querySelector('.claims').onclick=e=>{const el=e.target.closest('[data-remove-claim]');if(el)el.closest('.claimline').remove();};
      const variants=f.querySelector('.variants');
      f.querySelector('[data-add-variant]').onclick=()=>variants.insertAdjacentHTML('beforeend',variantLine({name:'',min:0},!variants.children.length));
      variants.onclick=e=>{const el=e.target.closest('[data-remove-variant]');if(el){el.closest('.variantline').remove();if(!variants.querySelector('input:checked') && variants.children.length)variants.querySelector('[type=radio]').checked=true;}};
      const del=f.querySelector('[data-action=delete]');if(del)del.onclick=async()=>{if(confirm('从此方案移除「'+s.name+'」？')){try{await remove(s.id);d.close();}catch(e){showError(e);}}};
    },onSubmit:async f=>{
      if(upload)await upload;
      for(const k of ['name','short','band','priceMode','scope','siteLabel','subsidy','note'])s[k]=t(f,k);
      for(const k of ['pack','cost','sale','margin','single','sites','perSite','subsidyUnit','subsidyQty','factoryCost'])s[k]=n(f,k);
      s.boxes=grades.map((_,i)=>n(f,'box'+i));s.inBundle=f.elements.inBundle.checked;
      s.claims=[...f.querySelectorAll('.claims:not(.variants) > .claimline')].map(el=>({dept:el.querySelector('[data-dept]').value.trim(),boxes:el.querySelector('[data-boxes]').value===''?null:Number(el.querySelector('[data-boxes]').value),brand:el.querySelector('[data-brand]').value==='yes'}));
      const styles=[...f.querySelectorAll('.variantline')];s.variants=styles.map(el=>({name:el.querySelector('[data-vname]').value.trim(),min:el.querySelector('[data-min]').value===''?null:Number(el.querySelector('[data-min]').value)}));s.preferred=Math.max(0,styles.findIndex(el=>el.querySelector('[type=radio]').checked));
      const errors=checkItem(s,stores);if(errors.length)return errors;await save(s);
    }});
}
