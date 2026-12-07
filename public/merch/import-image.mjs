import {newItem,grades} from './core.mjs';
import {modal} from './editors.mjs';
import {esc} from './ui-kit.mjs';

const itemFields=[['pack','件/箱'],['cost','到仓元/件'],['sale','到店元/件'],['single','单链箱数']];
const sum=values=>values.reduce((a,b)=>a+b,0);
const complete=tiers=>tiers.length===4 && tiers.every(Number.isSafeInteger);
function sampleRatios(tiers){
  const n=sum(tiers),scaled=tiers.map(x=>10000*x),bp=scaled.map(x=>Math.floor(x/n));
  const order=scaled.map((x,i)=>({i,rem:x%n})).sort((a,b)=>b.rem-a.rem||a.i-b.i);
  const extra=10000-sum(bp);
  for(let i=0;i<extra;i++)bp[order[i].i]++;
  return bp.map(x=>x/100);
}
export function mergeImage(plan,{stores,items},mode){
  const next=structuredClone(plan);
  if(mode!=='skip'){
    const {total,tiers,ungraded}=stores;
    if(total!==null && (!Number.isSafeInteger(total)||total<1))throw Error('门店总数须为正整数');
    if(complete(tiers)&&total!==null && (sum(tiers)>total || (ungraded!==null && sum(tiers)+ungraded!==total)))throw Error('四档和未分级数量与总数不符，请核对后写入');
    if(mode==='confirmed'){
      if(!complete(tiers)||!sum(tiers))throw Error('请补齐四档已确认上线店数');
      const target=Math.floor(next.base*Math.round(next.rate*100)/10000);
      if(!next.base || sum(tiers)!==target)throw Error('四档共 '+sum(tiers)+' 家，当前方案预计上线 '+target+' 家。请核对口径，或选择按在营门店导入');
      next.mode='manual';next.counts=tiers.slice();
    }else{
      if(total===null)throw Error('请核对并填写在营总数');
      next.base=total;
      if(mode==='ratio'){
        if(!complete(tiers)||!sum(tiers))throw Error('请补齐 S/A/B/C，或选择仅写入总数');
        next.ratios=sampleRatios(tiers);next.mode='ratio';
      }
    }
    next.storeSource={total,tiers:tiers.slice(),ungraded,mode,ratios:mode==='ratio'?next.ratios.slice():null};
  }
  const names=new Set();
  for(const item of items){
    const name=item.name.trim();
    if(!name)throw Error('请填写周边名称，或取消勾选该行');
    if(names.has(name))throw Error('识别结果有同名周边，请修改名称或取消重复行');
    names.add(name);
    const matches=next.items.filter(s=>s.name.trim()===name);
    if(matches.length>1)throw Error('方案中已有多个「'+name+'」，请先区分名称');
    const sku=matches[0] || {...newItem(),name,pack:null,priceMode:'pending',boxes:[null,null,null,null]};
    if(!matches.length)next.items.push(sku);
    for(const [key] of itemFields)if(item[key]!=null){
      if(key==='pack' && item.pack<1)throw Error('箱规必须至少为 1 件');
      sku[key]=item[key];
      if(key==='sale')sku.priceMode='fixed';
    }
    item.boxes.forEach((v,i)=>{if(v!=null)sku.boxes[i]=v;});
  }
  return next;
}

async function readImage(file){
  if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择 JPG、PNG 或 WebP 图片');
  if(file.size>16*1024*1024)throw Error('图片超过 16 MB，请先裁剪');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    let scale=Math.min(1,2700/Math.max(img.naturalWidth,img.naturalHeight));
    for(let i=0;i<5;i++){
      const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
      const data=c.toDataURL('image/jpeg',.9);
      if(data.length<990000)return data;
      scale*=.78;
    }
    throw Error('图片内容过多，请分段截图');
  }finally{URL.revokeObjectURL(url);}
}
const numeric=(label,key,value,decimal=false)=>'<input aria-label="'+esc(label)+'" data-k="'+key+'" type="number" min="0" step="'+(decimal?'any':'1')+'" value="'+esc(value??'')+'">';
function readNum(el){
  if(el.validity.badInput || el.value!=='' && (!el.validity.valid || el.valueAsNumber>10000000))throw Error('请检查「'+el.getAttribute('aria-label')+'」的数字');
  return el.value===''?null:el.valueAsNumber;
}
function review(result,plan){
  const {stores,items,warnings}=result;
  const hasStores=[stores.total,...stores.tiers,stores.ungraded].some(v=>v!=null);
  const hasTiers=complete(stores.tiers)&&sum(stores.tiers)>0;
  let html=warnings.map(w=>'<p class="help">'+esc(w)+'</p>').join('');
  if(hasStores){
    html+='<h3>门店数量</h3><div class="ocr-stores">'+[['合计','total',stores.total],...grades.map((g,i)=>[g+' 级',g,stores.tiers[i]]),['未分级','ungraded',stores.ungraded]].map(([label,key,n])=>'<label class="field">'+label+numeric(label,key,n)+'</label>').join('')+'</div>'+
    '<label class="field">写入方式<select name="storeMode"><option value="ratio" '+(hasTiers?'selected':'')+'>写入在营总数，按已分级样本占比估算铺货</option><option value="base" '+(!hasTiers?'selected':'')+'>仅写入在营总数，沿用方案分配</option><option value="confirmed">写入四档已确认上线店数</option><option value="skip">跳过门店数据</option></select></label><p class="help" data-basis></p>';
  }
  if(items.length){
    html+='<h3>周边明细</h3><p class="help">同名周边更新勾选行中的非空值。新周边缺少的箱规、价格和分配可在明细里继续补。</p>';
    html+=items.map((item,i)=>'<fieldset data-item class="ocr-item"><legend><label><input type="checkbox" data-use checked> '+(plan.items.some(x=>x.name===item.name)?'更新':'新增')+'周边 '+(i+1)+'</label></legend><label class="field">周边名称<input data-name value="'+esc(item.name)+'"></label><div class="grid">'+itemFields.map(([key,label])=>'<label class="field">'+label+numeric(label,key,item[key],key==='cost'||key==='sale')+'</label>').join('')+grades.map((g,j)=>'<label class="field">'+g+' 级箱/店'+numeric(g+' 级箱/店',g,item.boxes[j])+'</label>').join('')+'</div></fieldset>').join('');
  }
  return html+(!hasStores&&!items.length?'<p>没有识别到门店数量或周边名称，请换一张清晰的表格。</p>':'');
}
function readReview(form){
  const mode=form.elements.storeMode?.value||'skip';
  const get=(el,k)=>readNum(el.querySelector('[data-k="'+k+'"]'));
  const stores=mode==='skip'?null:{total:get(form,'total'),tiers:grades.map(g=>get(form,g)),ungraded:get(form,'ungraded')};
  const items=[...form.querySelectorAll('[data-item]')].filter(el=>el.querySelector('[data-use]').checked).map(el=>({
    name:el.querySelector('[data-name]').value,...Object.fromEntries(itemFields.map(([k])=>[k,get(el,k)])),boxes:grades.map(g=>get(el,g))
  }));
  return {mode,stores,items};
}
export function importImage(plan,account,apply){
  let selected=null,recognized=false,job=0,controller;
  modal({title:'识图填表',ok:'确认填入当前方案',body:
    '<label class="field">上传表格截图，或直接粘贴图片<input type="file" accept="image/png,image/jpeg,image/webp" data-file></label><img hidden data-preview class="ocr-preview" alt="待识别的表格截图"><p class="help">点击开始识别后，图片会发送至工作坊使用的 DeepSeek 接口。</p><button class="btn" type="button" data-run disabled>开始识别</button><span data-state role="status"></span><section data-review></section>',
    onReady:(f,d,showError)=>{
      const run=f.querySelector('[data-run]'),submit=f.querySelector('[type=submit]'),result=f.querySelector('[data-review]'),preview=f.querySelector('[data-preview]'),status=f.querySelector('[data-state]');
      submit.disabled=true;
      async function choose(file){
        const id=++job;controller?.abort();recognized=false;selected=null;result.replaceChildren();submit.disabled=true;run.disabled=true;preview.hidden=true;preview.removeAttribute('src');status.textContent='';f.querySelector('.error-box').textContent='';
        if(!file)return;
        try{const img=await readImage(file);if(id!==job||!d.open)return;selected=img;preview.src=img;preview.hidden=false;run.disabled=false;}catch(e){if(id===job)showError(e);}
      }
      f.querySelector('[data-file]').onchange=e=>choose(e.target.files[0]);
      d.onpaste=e=>{const file=[...e.clipboardData.items].find(x=>x.kind==='file'&&x.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();void choose(file);}};
      d.addEventListener('close',()=>{job++;controller?.abort();d.onpaste=null;},{once:true});
      run.onclick=async()=>{
        if(!selected)return;
        const id=++job;controller=new AbortController();recognized=false;submit.disabled=true;run.disabled=true;result.replaceChildren();f.querySelector('.error-box').textContent='';status.textContent=' 正在识别…';
        try{
          const r=await fetch('/api/merch/recognize',{method:'POST',credentials:'same-origin',signal:controller.signal,headers:{'Content-Type':'application/json','X-Workshop-Account':account},body:JSON.stringify({image:selected})});
          const data=await r.json();if(!r.ok)throw Error(data.error||'识别失败');
          if(id!==job||!d.open)return;
          result.innerHTML=review(data.result,plan);recognized=true;submit.disabled=!result.querySelector('input');status.textContent=' 识别完成，请核对后填入。';
          const basis=result.querySelector('[data-basis]');
          if(basis){
            function update(){try{const {stores,mode}=readReview(f);basis.textContent=stores && complete(stores.tiers)?'四档合计 '+sum(stores.tiers)+' 家'+(stores.total!==null?'，与总数相差 '+(stores.total-sum(stores.tiers))+' 家':'')+'。'+(mode==='ratio'?'估算分档时仅用四档合计作分母，沿用当前上线率。':''):'';}catch{basis.textContent='请核对数量。';}}
            f.oninput=update;update();
          }
        }catch(e){if(id===job&&d.open){showError(e);status.textContent='';}}finally{if(id===job)run.disabled=false;}
      };
    },onSubmit:async f=>{
      if(!recognized)throw Error('请先识别图片');
      const data=readReview(f);
      if(data.mode==='skip'&&!data.items.length)throw Error('请选择需要写入的数据');
      await apply(mergeImage(plan,data,data.mode));
    }});
}
