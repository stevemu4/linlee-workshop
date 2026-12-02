/* ===== materials-core.js：配方、规格、产品结构、首批备货与补货。只有一条计算路径（matReport）。 ===== */
const MAT_RECIPE_FIELDS=[['drink','饮品名称'],['name','原料名称'],['spu','SPU ID'],['amount','单杯用量','number'],['unit','单位','unit'],['temp','冷热'],['note','备注']];
const MAT_SPEC_FIELDS=[['name','原料名称'],['spu','SPU ID'],['storage','储存温度'],['pack','最小规格'],['incoming','来货箱规','number'],['selling','销售箱规','number'],['kitBoxes','组成箱数','number'],['yield','应产率','number'],['loss','损耗率','number'],['density','密度（g/ml）','number'],['shelf','保质期（天）','number'],['production','生产周期（天）','number'],['delivery','备仓送货周期（天）','number'],['moq','起订量（来货箱）','number'],['minShip','起送量（来货箱）','number'],['replenDays','补货周期（天）','number'],['replenMoq','补货起订量（来货箱）','number'],['stockSales','首批备货（销售箱）','number'],['note','备注']];
// 规格表按供应链表的顺序分组显示；已定首批在备货表里填。
const MAT_SPEC_GROUPS=[['基本',['name','spu','storage','pack','incoming','selling','kitBoxes']],['产出',['yield','loss','density','shelf']],['首批',['production','delivery','moq','minShip']],['补货',['replenDays','replenMoq']],['',['note']]];
// 导入时认得的列名：研发配方表、供应链规格表、旧模板
const MAT_ALIASES={drink:['饮品名称','饮品'],name:['原料名称','所需包材或原料','物料名称','包材或原料','原料'],spu:['spuid','spu'],amount:['单杯用量','所需用量','用量'],unit:['单位','配方单位','单位g/ml/个'],temp:['冷热'],note:['备注'],
  storage:['储存温度'],pack:['最小规格'],incoming:['来货箱规'],selling:['销售箱规'],kitBoxes:['组成箱数','每套全家桶','每套全家桶销售箱'],yield:['应产率'],loss:['损耗率'],density:['密度'],shelf:['保质期'],
  production:['生产周期'],delivery:['备仓送货周期','备仓周期'],moq:['起订量'],minShip:['起送量'],replenDays:['补货周期','补货生产周期'],replenMoq:['补货起订量'],stockSales:['首批备货','首批销售箱'],packText:['产品规格']};
const MAT_DAY_FIELDS=['production','delivery','replenDays','shelf'],MAT_BOX_FIELDS=['incoming','selling','kitBoxes','moq','minShip','replenMoq','stockSales'];

function matProduct(r){return r.drink.trim()+'｜'+(r.temp.trim()||'未分冷热')}
function matKey(r){return r.spu.trim()||'名称:'+r.name.trim()}
// 最小规格：850g/罐、250ml/瓶、1L/瓶；只写数字时按配方单位理解（供应链表常把单位写在表头）
function matPack(text,fallbackUnit){
  const raw=String(text??'').trim();
  const bare=raw.match(/^(\d+(?:\.\d+)?)$/);
  if(bare&&+bare[1]>0&&['g','ml','个'].includes(fallbackUnit))return {size:+bare[1],unit:fallbackUnit,label:'份',inferred:true};
  const m=raw.match(/^(\d+(?:\.\d+)?)\s*(kg|g|ml|mL|L|l|克|千克|毫升|升|个)\s*(?:\/\s*([^/]+))?$/);
  if(!m||+m[1]<=0)return null;
  const units={kg:['g',1000],g:['g',1],克:['g',1],千克:['g',1000],ml:['ml',1],mL:['ml',1],毫升:['ml',1],L:['ml',1000],l:['ml',1000],升:['ml',1000],个:['个',1]};
  const [unit,factor]=units[m[2]];return {size:+m[1]*factor,unit,label:(m[3]||'份').trim()};
}
// g、ml、个三类单位；g↔ml 需要密度，“个”不能和 g/ml 互换。
function matConvert(value,from,to,density){
  if(from===to)return value;
  if(!Number.isFinite(density)||density<=0)return null;
  if(from==='g'&&to==='ml')return value/density;
  if(from==='ml'&&to==='g')return value*density;
  return null;
}
function matUnitIssue(units,density){
  const set=new Set(units.filter(Boolean));
  if(set.size<=1)return '';
  if(set.has('个'))return `单位不一致（${[...set].join(' / ')}），“个”不能和 g、ml 互换`;
  return Number.isFinite(density)&&density>0?'':'g / ml 换算缺密度';
}
function matCeil(v){return Math.ceil(v-Math.min(1e-7,1e-10*Math.max(1,Math.abs(v))))}
// 配方行对规格：先 SPU，再同名，最后名称包含（如“冷冻柚子汁”对“柚子汁”），只在唯一时才算对上
function matResolve(recipe,specs){
  const spu=recipe.spu.trim(),name=recipe.name.trim();
  if(spu){const s=specs.find(x=>x.spu.trim()===spu);if(s)return {spec:s,how:'spu'}}
  if(!name)return null;
  const same=specs.find(x=>x.name.trim()===name&&(!spu||!x.spu.trim()));if(same)return {spec:same,how:'name'};
  const near=specs.filter(x=>x.name.trim()&&(!spu||!x.spu.trim())&&(name.includes(x.name.trim())||x.name.trim().includes(name)));
  return near.length===1?{spec:near[0],how:'near'}:null;
}
function matResolveSpec(recipe,specs){return matResolve(recipe,specs)?.spec}
function matNorm(s){return String(s).replace(/（[^）]*）|\([^)]*\)/g,'').replace(/^冷|^热/,'').replace(/[·\s]/g,'')}
function matSkuTemp(s){return s&&s.temp?s.temp:/^热/.test(String(s?.name??s).trim())?'热':'冷'}

/* ---------- 产品结构 ---------- */
function matTempShares(products,projects,N){
  const errors=[],notes=[],shares={};
  const temps=Object.fromEntries(products.map(p=>[p,p.split('｜')[1]]));
  const unknown=products.filter(p=>!['冷','热'].includes(temps[p]));
  if(unknown.length)errors.push(`${unknown.join('、')} 没填冷热。按冷热比例分配时，每款都要填“冷”或“热”。`);
  const hot=products.filter(p=>temps[p]==='热'),cold=products.filter(p=>temps[p]==='冷');
  let h=null;
  if(hot.length&&cold.length&&!errors.length){
    const used=projects.map(pr=>{const rows=pr.skus.map(s=>{const days=Math.min(N,s.dailyCups.length);return {temp:matSkuTemp(s),cups:s.dailyCups.slice(0,days).reduce((a,b)=>a+b,0),days}}).filter(r=>r.cups>0);const total=rows.reduce((a,r)=>a+r.cups,0);return {pr,rows,total,hot:rows.filter(r=>r.temp==='热').reduce((a,r)=>a+r.cups,0)}}).filter(x=>x.total>0);
    if(!used.length)errors.push('所选对标没有单品杯量，算不出冷热比例。改用平均分配或手填。');
    else if(used.every(x=>x.hot===0))errors.push('所选对标没有热饮单品。改成手填占比，或换有热饮的对标。');
    else{
      const wsum=used.reduce((a,x)=>a+x.pr.weight,0);h=used.reduce((a,x)=>a+x.hot/x.total*x.pr.weight,0)/wsum;
      notes.push('热饮占比 '+(h*100).toFixed(1)+'%：'+used.map(x=>`${x.pr.name} ${(x.hot/x.total*100).toFixed(1)}%`).join('，')+(used.length>1?'，按目标页权重合并':''));
    }
  }
  if(!errors.length){
    if(!hot.length)cold.forEach(p=>shares[p]=1/cold.length);
    else if(!cold.length)hot.forEach(p=>shares[p]=1/hot.length);
    else{hot.forEach(p=>shares[p]=h/hot.length);cold.forEach(p=>shares[p]=(1-h)/cold.length)}
  }
  return {shares,errors,notes,hotShare:h};
}
function matSkuShares(products,drinks,candidates,mapping){
  const errors=[],notes=[],shares={},links={},volumes={};
  products.forEach(p=>{
    const d=drinks[p],chosen=mapping[p];
    const matched=chosen?candidates.filter(c=>c.id===chosen):candidates.filter(c=>matNorm(c.name)===matNorm(d.drink)&&c.temp===(d.temp==='热'?'热':'冷'));
    links[p]=matched;
    if(!matched.length){errors.push(`${p} 还没对上参考单品，在表里选一个。`);return}
    volumes[p]=matched.reduce((a,c)=>a+c.cups/c.days,0)/matched.length;
  });
  const used=new Map();products.forEach(p=>(links[p]||[]).forEach(c=>{if(used.has(c.id)&&used.get(c.id)!==p)errors.push(`${c.name} 同时选给了两款饮品。`);used.set(c.id,p)}));
  if(!errors.length){const sum=products.reduce((a,p)=>a+volumes[p],0);products.forEach(p=>shares[p]=sum?volumes[p]/sum:0);notes.push('按参考单品的日均杯量求占比')}
  return {shares,errors,notes,links};
}

/* ---------- 项目里的原料数据 ---------- */
function matBlank(){return {version:4,recipe:[],specs:[],example:false,exampleName:'',importedKinds:{},N:null,mix:'temp',bench:'selected',mapping:{},manual:{},customCups:null,tier:0,plan:{cuts:'',decision:'',lastMile:'5',lockAll:''}}}
function mpSanitizePlan(v){
  const p={cuts:'',decision:'',lastMile:'5',lockAll:''};
  if(v&&typeof v==='object'&&!Array.isArray(v)){
    for(const k of Object.keys(p))if(v[k]!=null&&typeof v[k]!=='object')p[k]=String(v[k]).slice(0,50);
    // 老版本的「首批覆盖天数」：改过的话变成第一个分批切点
    if(v.cuts==null&&v.coverage!=null&&String(v.coverage)!=='14')p.cuts=String(v.coverage).slice(0,50);
  }
  if(p.lockAll!=='1')p.lockAll='';
  return p;
}
// 分批：切点「25,45」→ 第 1–25、26–45、46–N 天；留空按天数自动
function matAutoCuts(N){
  const cuts=N>=90?[25,45,65]:N>=45?[25,45]:N>=21?[14]:[];
  return cuts.filter(day=>day<N);
}
function matBatchEnds(cuts,N){
  const txt=String(cuts||'').trim();
  if(!txt)return {ends:[...matAutoCuts(N),N],auto:true};
  const parts=txt.split(/[,，、\s]+/).filter(Boolean),nums=parts.map(Number);
  if(nums.some(n=>!Number.isInteger(n)||n<1))return {ends:[...matAutoCuts(N),N],auto:true,error:'分批天数要写成 25,45 这样（第 25、45 天切开）。'};
  const ends=[...new Set(nums.filter(n=>n<N))].sort((a,b)=>a-b).slice(0,5);
  return {ends:[...ends,N],auto:false,dropped:nums.some(n=>n>=N)};
}
// 任何来源（旧版本、备份、其他标签页）的数据都先清洗：缺字段补空，类型不对丢掉。
function matSanitize(v){
  const b=matBlank();if(!v||typeof v!=='object'||Array.isArray(v))return b;
  const str=x=>x==null?'':String(x).slice(0,500);
  const rows=(list,fields,max)=>Array.isArray(list)?list.filter(r=>r&&typeof r==='object'&&!Array.isArray(r)).slice(0,max).map(r=>Object.fromEntries(fields.map(([k])=>[k,str(r[k])]))):[];
  const strMap=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.entries(o).slice(0,500).filter(([,x])=>x!=null&&typeof x!=='object').map(([k,x])=>[String(k).slice(0,300),str(x)])):{};
  b.recipe=rows(v.recipe,MAT_RECIPE_FIELDS,500);b.specs=rows(v.specs,MAT_SPEC_FIELDS,300);b.specs.forEach(s=>{if(s.loss==='')s.loss='0'});
  b.example=!!v.example;b.exampleName=['orange','warcraft'].includes(v.exampleName)?v.exampleName:'';
  b.importedKinds={recipe:!!v.importedKinds?.recipe,spec:!!v.importedKinds?.spec};
  b.N=Number.isInteger(v.N)&&v.N>=1&&v.N<=90?v.N:null;
  b.mix={auto:'sku',sku:'sku',temp:'temp',equal:'equal',manual:'manual'}[v.mix]||'temp';
  b.bench=v.bench==='example'?'example':'selected';
  b.mapping=strMap(v.mapping);b.manual=strMap(v.manual);
  b.customCups=Number.isFinite(v.customCups)&&v.customCups>=0?v.customCups:null;
  const tier=v.tier??v.detail;b.tier=Number.isInteger(tier)&&tier>=0&&tier<=4?tier:0;
  b.plan=mpSanitizePlan(v.plan);
  return b;
}
// 魔兽抹茶三杯：研发配方表 + 供应链建议确定版（2026-10）。牛乳的补货周期原表填成了“200箱”，这里留空。
function matExampleData(){
  const recipe=[];
  const add=(drink,temp,rows)=>rows.forEach(([name,spu,amount,unit])=>recipe.push({drink,temp,name,spu,amount:String(amount),unit,note:''}));
  add('抹茶椰青水','冷',[['抹茶粉','SPU0090',3.75,'g'],['味全纯牛乳','SPU0303',18.75,'ml'],['雀巢淡奶油','',25,'g']]);
  add('香柚抹茶奶','冷',[['抹茶粉','SPU0090',3.75,'g'],['味全纯牛乳','SPU0303',58.75,'ml'],['雀巢淡奶油','',25,'g'],['冷冻柚子汁','SPU0240',20,'ml']]);
  add('热香柚抹茶奶','热',[['抹茶粉','SPU0090',3,'g'],['味全纯牛乳','SPU0303',75,'ml'],['雀巢淡奶油','',20,'g']]);
  const spec=(name,spu,storage,pack,incoming,selling,extra={})=>({name,spu,storage,pack,incoming:String(incoming),selling:String(selling),kitBoxes:'1',yield:'100',loss:'0',density:'',shelf:'',production:'',delivery:'',moq:'',minShip:'',replenDays:'',replenMoq:'',stockSales:'',note:'',...extra});
  return {recipe,specs:[spec('抹茶粉','SPU0090','常温','100',1,2),spec('味全纯牛乳','SPU0303','常温','250',12,12,{production:'10',delivery:'5',moq:'200',minShip:'200',replenMoq:'200',note:'原表补货周期填的是“200箱”，待供应链确认'}),spec('雀巢淡奶油','','常温','1000',12,2,{production:'20',delivery:'5',moq:'100',minShip:'100',replenDays:'15',replenMoq:'100'}),spec('柚子汁','','冷冻','1000',12,1)]};
}
function matOrangeData(){
  const name='橙子项目罐头（SPU0221）';
  return {recipe:['冷','热'].map(temp=>({drink:'橙子冰柠茶',temp,name,spu:'SPU0221',amount:'30',unit:'g',note:'截图：每杯净用量 30g，只核算这一种原料'})),specs:[{name,spu:'SPU0221',storage:'常温',pack:'850g/罐',incoming:'12',selling:'4',yield:'60',loss:'0',production:'10',delivery:'7',moq:'100',replenDays:'15',replenMoq:'200',shelf:'',density:'',stockSales:'',kitBoxes:'',note:'850g 整罐，60% 产出'}]};
}

/* ---------- CSV / Excel 导入 ---------- */
function matCSV(rows){
  const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  return '﻿'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
}
function matReadCSV(text){
  const rows=[];let row=[],cell='',quoted=false;
  text=text.replace(/^﻿/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else if(!quoted&&cell!=='')throw Error('CSV 引号位置不对');else quoted=!quoted}
    else if(c===','&&!quoted){row.push(cell);cell=''}
    else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=''}
    else cell+=c;
  }
  if(quoted)throw Error('CSV 引号没闭合');if(cell||row.length){row.push(cell);rows.push(row)}return rows;
}
// 认得研发配方表和供应链规格表：表头别名、表头前的标题行、合并单元格的饮品名、同一 sheet 里两张表、数字后的“天/箱/%”。
// 返回行数组，另挂 warnings（导入提醒）、supply（配方表右侧的供应链列，按原料合并进规格表）。
function matImportRows(rows,kind){
  const fields=kind==='recipe'?MAT_RECIPE_FIELDS:MAT_SPEC_FIELDS;
  const norm=s=>String(s??'').replace(/^﻿/,'').replace(/[\s（）()%:：]/g,'').toLowerCase();
  const isName=c=>MAT_ALIASES.name.map(norm).includes(norm(c));
  const h=rows.findIndex(r=>r.some(isName)&&r.some(c=>kind==='recipe'?MAT_ALIASES.drink.map(norm).includes(norm(c)):norm(c).startsWith('最小规格')));
  if(h<0)throw Error(kind==='recipe'?'没找到配方表头：要有「饮品名称」和「原料名称 / 所需包材或原料」两列。':'没找到规格表头：要有「原料名称 / 物料名称」和「最小规格」两列。');
  const header=rows[h].map(norm),taken=new Set(),idx={};
  const keys=[...fields.map(f=>f[0]),...(kind==='recipe'?['production','delivery','moq','minShip','replenDays','replenMoq','packText']:[])];
  // 先精确匹配，再按开头匹配（“来货箱规 箱/n*最小规格”→来货箱规），一列只给一个字段
  for(const pass of ['exact','start'])for(const k of keys){
    if(idx[k]!=null)continue;
    const al=[...(MAT_ALIASES[k]||[]),(fields.find(f=>f[0]===k)||[])[1]].filter(Boolean).map(norm);
    const at=header.findIndex((c,n)=>c&&!taken.has(n)&&al.some(a=>pass==='exact'?c===a:c.startsWith(a)));
    if(at>=0){idx[k]=at;taken.add(at)}
  }
  const required=kind==='recipe'?['drink','name','amount','unit']:['name','pack','incoming'];
  const missing=required.filter(k=>idx[k]==null);
  if(missing.length)throw Error('缺少必填列：'+missing.map(k=>fields.find(f=>f[0]===k)[1]).join('、'));
  // 数据到第一行空行或下一张表的表头为止
  const data=[];
  for(const r of rows.slice(h+1)){
    const filled=r.some(c=>String(c??'').trim());
    if(!filled){if(data.length)break;continue}
    if(r.some(isName)||r.some(c=>['饮品名称','最小规格'].includes(norm(c))))break;
    data.push(r);
  }
  if(!data.length)throw Error('表里没有数据行。');
  if(data.length>(kind==='recipe'?500:300))throw Error('行数太多：配方最多 500 行，规格最多 300 行。');
  const warnings=[],supply=[];let lastDrink='',inferred=0;
  const cell=(row,k)=>idx[k]==null?'':String(row[idx[k]]??'').trim();
  const number=(raw,k,title,line,strict)=>{
    let v=raw.replace(/[,，]/g,'').replace(/\s/g,'');
    if(!v)return '';
    if(/箱$/.test(v)&&MAT_DAY_FIELDS.includes(k)){warnings.push(`第 ${line} 行「${title}」填的是「${raw}」，应该是天数，已留空。`);return ''}
    if(/天$/.test(v)&&MAT_BOX_FIELDS.includes(k)){warnings.push(`第 ${line} 行「${title}」填的是「${raw}」，应该是箱数，已留空。`);return ''}
    v=v.replace(/[%％天箱件包瓶罐袋个]$/,'');
    if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)){if(strict)throw Error(`第 ${line} 行「${title}」要填数字。`);warnings.push(`第 ${line} 行「${title}」看不懂（${raw}），已留空。`);return ''}
    return v;
  };
  const out=data.map((row,n)=>{
    const line=h+2+n,o={};
    for(const [k,title,type] of fields){
      let v=cell(row,k);if(v.length>500)throw Error(`第 ${line} 行文本太长。`);
      if(type==='number'){v=number(v,k,title,line,k==='amount');if(!v&&k==='yield')v='100';if(!v&&k==='loss')v='0'}
      if(k==='unit'&&v){v=({克:'g',毫升:'ml',mL:'ml',ML:'ml',G:'g'}[v]||v);if(!['g','ml','个'].includes(v))throw Error(`第 ${line} 行单位只能是 g / ml / 个。`)}
      o[k]=v;
    }
    if(kind==='recipe'){
      if(!o.drink&&o.name)o.drink=lastDrink;else if(o.drink)lastDrink=o.drink;   // 合并单元格
      if(!o.temp&&o.drink){o.temp=/^热/.test(o.drink)?'热':'冷';inferred++}
      const sp={name:o.name,spu:o.spu};let any=false;
      for(const k of ['production','delivery','moq','minShip','replenDays','replenMoq']){const t=(MAT_SPEC_FIELDS.find(f=>f[0]===k)||[])[1];const v=number(cell(row,k),k,t,line,false);if(v){sp[k]=v;any=true}}
      const pt=cell(row,'packText');if(pt){sp.packText=pt;any=true}
      if(any)supply.push(sp);
    }
    return o;
  }).filter(o=>kind==='recipe'?o.name:(o.name||o.spu));
  if(kind==='recipe'&&out.some(o=>!o.drink||o.amount===''||!o.unit))throw Error('有配方行缺饮品、用量或单位，检查一下合并单元格。');
  if(inferred)warnings.push(`表里没有冷热列，按饮品名判断：名字以「热」开头的算热饮，其余算冷饮（${inferred} 行）。`);
  out.warnings=[...new Set(warnings)];out.supply=supply;return out;
}
// “250ml*12瓶” → 最小规格 250ml/瓶，来货箱规 12
function matParsePackText(t){
  const m=String(t).replace(/\s/g,'').match(/^(\d+(?:\.\d+)?)(kg|g|ml|mL|L|l)[*×xX](\d+)([^/]*)/);
  if(!m)return null;const label=(m[4]||'份').replace(/\/?箱$/,'')||'份';
  return {pack:`${m[1]}${m[2]}/${label}`,incoming:m[3]};
}
// 把配方表带的供应链列合并进规格表：只填空着的格子，不覆盖已有值
function matMergeSupply(specs,supply){
  let filled=0,added=0;const blank=()=>Object.fromEntries(MAT_SPEC_FIELDS.map(([k])=>[k,k==='yield'?'100':k==='loss'?'0':'']));
  for(const sp of supply){
    let s=matResolveSpec({name:sp.name,spu:sp.spu},specs);
    if(!s){const pt=sp.packText&&matParsePackText(sp.packText);s={...blank(),name:sp.name,spu:sp.spu||'',...(pt||{}),note:pt?'由配方表的产品规格生成，销售箱规待补':'由配方表生成，规格待补'};specs.push(s);added++}
    for(const k of ['production','delivery','moq','minShip','replenDays','replenMoq'])if(sp[k]&&!s[k]){s[k]=sp[k];filled++}
    if(sp.packText&&!s.incoming){const pt=matParsePackText(sp.packText);if(pt){s.incoming=pt.incoming;filled++}}
  }
  return {filled,added};
}

/* ---------- 目标杯数（来自目标页） ---------- */
const MAT_TIERS=[1,1.1,1.2,1.3];
function matTarget(){
  const N=M.N??S.N,R=compute(N,N===S.N?S.submitted:null),ok=!R.error&&R.target!=null;
  // 第 d 天累计目标杯数（目标页同一条曲线）；按单品时按各产品杯数相加
  const cupsAt=d=>!ok||d<=0?0:R.method==='sku'?R.items.reduce((s,it)=>s+it.cumA[Math.min(d,R.H)-1],0)*R.adj*R.target/R.modelTarget:targetAt(R,d)/R.price;
  const tiers=MAT_TIERS.map(m=>{const gmv=ok?R.target*m:null;return {label:Math.round(m*100)+'%',gmv,cups:gmv==null?null:gmv/R.price}});
  tiers.push({label:'自定义',cups:M.customCups,gmv:M.customCups==null||!ok?null:M.customCups*R.price,custom:true});
  const notes=[];
  if(ok&&R.method!=='sku'){const ext=R.rows.filter(r=>N>r.p.maxDay);if(ext.length)notes.push(`${ext.map(r=>r.p.name).join('、')} 数据不够 ${N} 天，原料量跟着是外推值。`)}
  const error=R.error||(!R.rows.length?(R.method==='sku'?'目标页还没加本次产品。':'目标页还没选对标。'):R.target==null?'目标页还没算出目标，检查一下参数。':'');
  const chosen=tiers[M.tier],base=ok?cupsAt(N):0;
  const curve=ok&&chosen.cups!=null&&base>0?d=>cupsAt(Math.min(d,Math.max(N,R.H||60)))*chosen.cups/base:null;
  if(ok&&R.method==='sku'){const ext=R.items.filter(it=>it.fitFrom!=null&&N>=it.fitFrom);if(ext.length)notes.push(`${ext.map(it=>it.prod.name).join('、')} 数据不够 ${N} 天，原料量跟着是外推值。`)}
  return {R,N,price:ok?R.price:null,stores:ok?R.nowStores:null,launch:normDate(S.launch)||'',tiers,chosen,notes,error,curve};
}
function matBenchProjects(T){
  if(M.bench==='example')return DATA.filter(p=>p.name==='魔兽联名上新项目').map(p=>({p,weight:1}));
  // 按单品：本次产品的预测杯量就是结构
  if(T.R.method==='sku')return [{p:{id:'本次产品',name:'本次产品',skuCups:T.R.items.map(it=>({name:it.prod.name,temp:matSkuTemp(it.s),dailyCups:it.actual}))},weight:1}];
  return T.R.rows.map(r=>({p:r.p,weight:r.share??1}));
}
function matCandidates(T){
  const out=[];
  matBenchProjects(T).forEach(({p})=>(p.skuCups||[]).forEach(s=>{const days=Math.min(T.N,s.dailyCups.length),cups=s.dailyCups.slice(0,days).reduce((a,b)=>a+b,0);if(cups>0)out.push({id:p.id+'::'+s.name,name:s.name,temp:matSkuTemp(s),project:p.name,days,cups})}));
  return out;
}
function matProducts(){return [...new Set(M.recipe.filter(r=>r.drink.trim()).map(matProduct))]}
function matMix(T){
  const products=matProducts(),drinks=Object.fromEntries(M.recipe.filter(r=>r.drink.trim()).map(r=>[matProduct(r),r]));
  let res={shares:{},errors:[],notes:[],links:{}};
  if(!products.length)res.errors.push('先填至少一款饮品的配方。');
  else if(M.mix==='equal')products.forEach(p=>res.shares[p]=1/products.length);
  else if(M.mix==='manual'){
    products.forEach(p=>res.shares[p]=+(M.manual[p]??'')/100);
    const total=Object.values(res.shares).reduce((a,b)=>a+b,0);
    if(products.some(p=>M.manual[p]==null||M.manual[p]===''||!Number.isFinite(res.shares[p])||res.shares[p]<0)||Math.abs(total-1)>1e-6)res.errors.push(`手填占比合计 ${+(total*100).toFixed(2)}%，要等于 100%。`);
  }else if(M.mix==='temp'){
    if(T.error&&M.bench!=='example')res.errors.push('冷热比例要参考目标页的对标：'+T.error);
    else res={...res,...matTempShares(products,matBenchProjects(T).map(({p,weight})=>({name:p.name,weight,skus:p.skuCups||[]})),T.N)};
  }else res={...res,...matSkuShares(products,drinks,matCandidates(T),M.mapping)};
  return {products,candidates:M.mix==='sku'?matCandidates(T):[],...res};
}
// 输入检查：只拦真正算不了的情况。
function matValidate(){
  const errors=[];
  const specs=M.specs.filter(s=>s.name.trim()||s.spu.trim()),recipes=M.recipe.filter(r=>r.drink.trim()||r.name.trim()||r.spu.trim());
  const keys=new Set(),names=new Set();
  specs.forEach(s=>{
    const k=matKey(s);if(!s.name.trim()||keys.has(k)||names.has(s.name.trim()))errors.push(`${s.name||s.spu}：原料名不能空，名称和 SPU 不能重复。`);keys.add(k);names.add(s.name.trim());
  });
  const seen=new Set();recipes.forEach((r,i)=>{
    if(!r.drink.trim()||!r.name.trim()||r.amount===''||!Number.isFinite(+r.amount)||+r.amount<0||!['g','ml','个'].includes(r.unit))errors.push(`配方第 ${i+1} 行：补齐饮品、原料、用量和单位。`);
    if(r.temp&&!['冷','热'].includes(r.temp))errors.push(`配方第 ${i+1} 行：冷热只填“冷”“热”或留空。`);
    const key=matProduct(r)+'::'+matKey(r);if(seen.has(key))errors.push(`${r.drink} / ${r.name}：同一款饮品里原料重复，合并用量。`);seen.add(key);
  });
  return {errors:[...new Set(errors)],specs,recipes};
}

/* ---------- 首批备货与补货报告 ---------- */
function mpNum(v){return v===null||v===undefined||String(v).trim()===''?null:Number.isFinite(+v)?+v:null}
function mpInt(v,min=0){const n=mpNum(v);return Number.isSafeInteger(n)&&n>=min?n:null}
function matReport(T,mix,specs,recipes,plan,today){
  plan=mpSanitizePlan(plan);
  const N=Number.isInteger(T.N)&&T.N>0?T.N:1,cut=matBatchEnds(plan.cuts,N),ends=cut.ends,lockAll=plan.lockAll==='1';
  const coverage=ends[0],lastMile=mpInt(plan.lastMile),launch=normDate(T.launch),
    decision=plan.decision?normDate(plan.decision):addDays(launch,4),
    end=addDays(launch,coverage-1),start=end?addDays(end,1):null;
  const errors=[];
  if(cut.error)errors.push(cut.error);
  if(lastMile===null||lastMile>365)errors.push('到店配送天数要是 0–365 的整数。');
  if(plan.decision&&!decision)errors.push('补货决策日无效。');
  const shares=mix.shares||{},products=mix.products||[],mixOK=!mix.errors.length&&products.length>0&&products.every(p=>Number.isFinite(shares[p])&&shares[p]>=0)&&Math.abs(products.reduce((s,p)=>s+shares[p],0)-1)<1e-5;
  const target=T.chosen,cups=target&&Number.isFinite(target.cups)&&target.cups>=0?target.cups:null;
  const curve=T.curve||(d=>cups==null?null:cups*Math.min(d,N)/N);
  const batches=ends.map((b,i)=>{const from=i?ends[i-1]+1:1,c=cups==null?null:curve(b)-curve(from-1);
    return {k:i+1,from,to:b,days:b-from+1,cups:c,perStore:c!=null&&T.stores>0?c/T.stores:null,arriveBy:launch?addDays(launch,from-1):null,startDate:launch?addDays(launch,from-1):null,endDate:launch?addDays(launch,b-1):null}});
  const stores=Number.isFinite(T.stores)&&T.stores>0?T.stores:null;
  const list=specs.filter(s=>s.name.trim()||s.spu.trim()).map(s=>({...s,_src:s}));
  const link=new Map(recipes.filter(r=>r.name.trim()||r.spu.trim()).map(r=>[r,matResolve(r,list)]));
  for(const [r,l] of link)if(!l){const ghost={name:r.name,spu:r.spu,pack:'',incoming:'',selling:'',yield:'',loss:'0',stockSales:'',kitBoxes:'',replenDays:'',delivery:'',replenMoq:'',production:'',moq:'',minShip:'',density:'',shelf:'',missingSpec:true,_src:null};list.push(ghost);for(const [r2,l2] of link)if(!l2&&(r2===r||(r2.spu.trim()&&r2.spu.trim()===r.spu.trim())||(!r2.spu.trim()&&!r.spu.trim()&&r2.name.trim()===r.name.trim())))link.set(r2,{spec:ghost,how:'ghost'})}
  const rows=list.map(s=>{
    const rs=[...link].filter(([,l])=>l&&l.spec===s).map(([r])=>r),notes=[],hints=[];
    const recipeUnit=rs.find(r=>['g','ml','个'].includes(r.unit))?.unit;
    const key=matKey(s),pack=matPack(s.pack,recipeUnit),selling=mpInt(s.selling,1),incoming=mpInt(s.incoming,1),stock=mpInt(s.stockSales),kit=mpInt(s.kitBoxes),yieldRate=mpNum(s.yield),loss=mpNum(s.loss||'0'),density=mpNum(s.density);
    let needDensity=false;
    if(s.missingSpec)notes.push('规格表里没有这个原料');
    if(!rs.length)notes.push('没有饮品用到它');
    if(!pack&&!s.missingSpec)notes.push('最小规格要写成 850g/罐 这样');
    if(pack?.inferred)hints.push(`最小规格没写单位，按配方单位 ${pack.unit} 算`);
    const near=[...new Set(rs.filter(r=>link.get(r).how==='near').map(r=>r.name.trim()))];
    if(near.length)hints.push(`配方里叫「${near.join('、')}」，按名称对上`);
    if(!s.missingSpec&&(yieldRate===null||yieldRate<=0||yieldRate>100))notes.push('应产率待补');
    if(loss===null||loss<0||loss>100)notes.push('损耗率要在 0–100%');
    if(!mixOK)notes.push('产品占比待确认');
    const seen=new Set();let perCup=0,shareUsed=0;const details=[];
    for(const r of rs){
      const product=matProduct(r),amount=mpNum(r.amount),share=shares[product];
      if(!r.drink.trim()||amount===null||amount<0||!['g','ml','个'].includes(r.unit)){notes.push('单杯用量或单位待补');continue}
      if(seen.has(product)){notes.push('同款饮品配方重复');continue}seen.add(product);
      const converted=pack?matConvert(amount,r.unit,pack.unit,density):null;
      if(converted===null){if(pack){const u=matUnitIssue([r.unit,pack.unit],density);notes.push(u||'单位待确认');needDensity=/密度/.test(u)}continue}
      if(!Number.isFinite(share)||share<0)continue;
      perCup+=converted*share;if(amount>0)shareUsed+=share;
      details.push({product,amount,unit:r.unit,share,converted,cups:cups===null?null:cups*share,raw:cups===null?null:cups*share*converted});
    }
    if(!selling&&!s.missingSpec)notes.push('销售箱规待补');if(!incoming&&!s.missingSpec)notes.push('来货箱规待补');
    const factor=yieldRate>0&&loss!==null?100/yieldRate*(1+loss/100):null;
    const valid=!notes.length,netAll=valid?perCup:null;
    // 用到它的饮品，每杯平均净用量（供应链表里的“单杯用量”）
    const netUsing=valid&&shareUsed>0?perCup/shareUsed:null;
    perCup=valid?perCup*factor:null;
    const cupsPerPack=netUsing>0?pack.size/factor/netUsing:null,cupsPerSell=cupsPerPack!=null&&selling?cupsPerPack*selling:null,cupsPerKit=cupsPerSell!=null&&kit?cupsPerSell*kit:null;
    const storeDailyUsing=cups!==null&&stores&&T.N>0?cups*shareUsed/stores/T.N:null,kitDays=cupsPerKit!=null&&storeDailyUsing>0?cupsPerKit/storeDailyUsing:null;
    const demand=perCup!==null&&cups!==null?perCup*cups:null,stockAmount=stock!==null&&selling!==null&&pack?stock*selling*pack.size:null;
    const capacityTotal=stockAmount!==null&&perCup>0?stockAmount/perCup:null,capacity=capacityTotal===null?null:capacityTotal*shareUsed;
    const toSales=d=>d!==null&&pack&&selling!==null?matCeil(d/pack.size/selling):null;
    const neededSales=toSales(demand),neededPacks=demand!==null&&pack?matCeil(demand/pack.size):null,neededIncoming=neededPacks!==null&&incoming!==null?matCeil(neededPacks/incoming):null;
    const reserved=stores!==null&&kit!==null?stores*kit:null,single=stock!==null&&reserved!==null?stock-reserved:null;
    const firstDemand=perCup!==null&&batches[0].cups!=null?perCup*batches[0].cups:null,firstSales=toSales(firstDemand);
    const recommend=firstSales===null?null:Math.max(firstSales,reserved??0),reason=recommend===null?'待补':reserved!==null&&reserved>firstSales?'按铺货下限':'按销售';
    const toIncoming=n=>n!=null&&selling&&incoming?matCeil(n*selling/incoming):null,recommendIncoming=toIncoming(recommend),firstIncoming=toIncoming(stock??recommend);
    const firstProd=mpInt(s.production),transport=mpInt(s.delivery),moqFirst=mpInt(s.moq),minShip=mpInt(s.minShip);
    const firstLead=firstProd!==null&&transport!==null&&lastMile!==null&&lastMile<=365?firstProd+transport+lastMile:null,firstLatest=firstLead!==null&&launch?addDays(launch,-firstLead):null;
    const production=mpInt(s.replenDays),moq=mpInt(s.replenMoq),lead=production!==null&&transport!==null&&lastMile!==null&&lastMile<=365?production+transport+lastMile:null;
    const later=lockAll?lastMile:lead;
    const bx=batches.map((b,i)=>{const dm=perCup!==null&&b.cups!=null?perCup*b.cups:null,sales=i?toSales(dm):recommend,ld=i?later:firstLead,latestB=i?(ld!=null&&b.arriveBy?addDays(b.arriveBy,-ld):null):null;
      return {k:b.k,demand:dm,sales,incoming:sales!=null&&selling&&incoming?matCeil(sales*selling/incoming):null,lead:ld,latest:i?latestB:null,late:!!latestB&&latestB<today}});
    const arrival=lead!==null&&decision?addDays(decision,lead):null,latest=lead!==null&&start?addDays(start,-lead):null,gap=arrival&&start?Math.max(0,diffDays(arrival,start)):null;
    const moqSales=moq!==null&&incoming!==null&&selling!==null?moq*incoming/selling:null,moqRatio=moqSales!==null&&stock>0?moqSales/stock:null;
    const daily=demand!==null&&stores!==null&&T.N>0?demand/stores/T.N:null,packDays=daily>0&&selling!==null&&pack?selling*pack.size/daily:null,shelf=mpInt(s.shelf,1);
    for(const [value,label,n] of [[s.stockSales,'首批备货',stock],[s.kitBoxes,'组成箱数',kit],[s.production,'生产周期',firstProd],[s.replenDays,'补货周期',production],[s.delivery,'备仓送货周期',transport],[s.replenMoq,'补货起订量',moq],[s.moq,'起订量',moqFirst],[s.minShip,'起送量',minShip]])if(value!==undefined&&value!==''&&n===null)notes.push(label+'要填非负整数');
    return {s,key,src:s._src,pack,selling,incoming,stock,kit,notes:[...new Set(notes)],hints,needDensity,details:details.map(d=>({...d,required:valid&&d.raw!==null?d.raw*factor:null})),perCup,netAll,netUsing,cupsPerPack,cupsPerSell,cupsPerKit,storeDailyUsing,kitDays,demand,stockAmount,capacityTotal,capacity,shareUsed,targetCups:batches[0].cups===null||!mixOK||!rs.length?null:batches[0].cups*shareUsed,totalCups:cups===null||!mixOK||!rs.length?null:cups*shareUsed,neededPacks,neededSales,neededIncoming,reserved,single,recommend,recommendIncoming,firstIncoming,reason,
      firstProd,firstLead,firstLatest,firstLate:!!firstLatest&&firstLatest<today,moqFirst,minShip,moqFirstOver:moqFirst!=null&&firstIncoming!=null&&moqFirst>firstIncoming,minShipOver:minShip!=null&&firstIncoming!=null&&minShip>firstIncoming,
      production,transport,lead,later,batches:bx,firstDemand,arrival,latest,gap,moq,moqSales,moqRatio,late:!!latest&&latest<today,daily,packDays,shelf,shelfRisk:shelf!==null&&packDays!==null&&packDays>shelf};
  });
  const limits=rows.filter(r=>r.capacityTotal!==null).map(r=>r.capacityTotal);
  const bottleneck=limits.length?Math.min(...limits):null;
  const gaps=rows.filter(r=>r.gap!==null).map(r=>r.gap),firsts=rows.filter(r=>r.firstLatest).map(r=>r.firstLatest).sort();
  const kits=rows.filter(r=>r.kitDays!=null),kitMin=kits.length?kits.reduce((a,b)=>b.kitDays<a.kitDays?b:a):null;
  // 首批能撑到第几天：沿目标曲线找；超出 N 天按最后 7 天日均往后推
  let bottleneckDays=null;
  if(bottleneck!==null&&cups>0){
    let d=0;while(d<N&&curve(d+1)<=bottleneck)d++;
    if(d<N){const a=curve(d),b=curve(d+1);bottleneckDays=d+(b>a?(bottleneck-a)/(b-a):0)}
    else{const tail=(curve(N)-curve(Math.max(0,N-7)))/Math.min(7,N);bottleneckDays=N+(tail>0?(bottleneck-curve(N))/tail:0)}
  }
  batches.forEach((b,i)=>{const ls=rows.map(r=>r.batches[i]?.latest).filter(Boolean).sort();b.latest=i?ls[0]||null:firsts[0]||null;b.names=i?rows.filter(r=>r.batches[i]?.latest&&r.batches[i].latest===b.latest).map(r=>r.s.name):rows.filter(r=>r.firstLatest&&r.firstLatest===firsts[0]).map(r=>r.s.name)});
  return {T,mix,plan,target,cups,stores,launch,decision,end,start,coverage,lastMile,rows,errors,mixOK,bottleneck,batches,batchAuto:cut.auto,batchDropped:!!cut.dropped,lockAll,
    bottleneckDays,
    unknownCaps:rows.filter(r=>r.capacityTotal===null).length,
    bottleneckNames:rows.filter(r=>bottleneck!==null&&r.capacityTotal!==null&&Math.abs(r.capacityTotal-bottleneck)<.001).map(r=>r.s.name),
    firstLatest:firsts[0]||null,firstNames:rows.filter(r=>r.firstLatest&&r.firstLatest===firsts[0]).map(r=>r.s.name),firstUnknown:rows.filter(r=>!r.firstLatest).length,
    kitMin,maxGap:gaps.length?Math.max(...gaps):null,unknownRisk:rows.filter(r=>r.gap===null).length,today};
}
