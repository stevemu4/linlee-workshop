import {includeSourcePages} from './source-pages.mjs';

// 宣讲会 v2：页面结构按人工终稿（魔兽 / 桃子）设计。
// 「活动产品及运营方案」由其他部门填充，这里只保留章节页。
export const SECTION_POLICY={activity_products_and_operations:'divider_only',online_communications:'required'};
export const PENDING='待确认';
export const FIXED_SOURCES=[1,3,4,10,11,13,28];

export const text=(v,fallback=PENDING)=>v===0?'0':(Array.isArray(v)?v.map(x=>text(x,'')).filter(Boolean).join('、'):typeof v==='string'||typeof v==='number'?String(v).trim():'')||fallback;
const str=(v,max=2000)=>{const t=text(v,'');if(t.length>max)throw new Error(`生成字段超过 ${max} 字，请精简后重试；内容未截断。`);return t};
const bounded=(v,n)=>{if(v.length>n)throw new Error(`生成列表超过 ${n} 项，请分批生成；内容未截断。`);return v};
const arr=(v,n=100)=>bounded(Array.isArray(v)?v.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)):[],n);
const strs=(v,n=20,max=300)=>bounded((Array.isArray(v)?v:typeof v==='string'?v.split('\n'):[]).map(x=>str(x,max)).filter(Boolean),n);
const imgId=v=>/^img-[a-f0-9]{16}$/.test(String(v||''))?String(v):'';
const three=v=>[0,1,2].map(i=>str(bounded(Array.isArray(v)?v:[],3)[i],400));
const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
const or=(v,f=PENDING)=>v||f;

export function normalizeBriefing(raw){
  if(!raw||!raw.briefing||typeof raw.briefing!=='object'||Array.isArray(raw.briefing))throw new Error('生成结果不完整，请重试。');
  const b=raw.briefing,p=b.project||{},r=b.rhythm||{},f=b.faq||{};
  return {schema_version:'2.0',section_policy:{...SECTION_POLICY},briefing:{
    project:{short_name:str(p.short_name,40),level:str(p.level,20),launch_date:str(p.launch_date,30),theme_title:str(p.theme_title,40),theme_subtitle:str(p.theme_subtitle,40),theme_explanation:str(p.theme_explanation,420),store_scope_label:str(p.store_scope_label,20)},
    kv_image:imgId(b.kv_image),
    products:arr(b.products,36).map(x=>({series:str(x.series,30)||'新品',tier:x.tier==='secondary'?'secondary':'main',name:str(x.name,40),temps:str(x.temps,10),ingredients:str(x.ingredients,120),flavor:str(x.flavor,20),size:str(x.size,40),image:imgId(x.image)})).filter(x=>x.name),
    serving_tips:strs(b.serving_tips,6,160),
    merch:{summary:strs(b.merch?.summary,8,60),zones:arr(b.merch?.zones,24).map(z=>({title:str(z.title,30),items:arr(z.items,60).map(i=>({name:str(i.name,30),image:imgId(i.image)})).filter(i=>i.name)})).filter(z=>z.items.length)},
    rhythm:{phases:arr(r.phases,3).map(x=>({name:str(x.name,12),dates:str(x.dates,30)})),store:three(r.store),comms_channels:str(r.comms_channels,200),comms:three(r.comms),market:[0,1,2].map(i=>{const m=arr(r.market,3)[i]||{};return {headline:str(m.headline,30),detail:str(m.detail,60)}})},
    media_plans:arr(b.media_plans,8).map(m=>({title:str(m.title,80),topics:str(m.topics,200),columns:arr(m.columns,120).map(c=>({phase:str(c.phase,12),date:str(c.date,16),time:str(c.time,12)})),rows:arr(m.rows,8).map(x=>({label:str(x.label,30),cells:bounded(Array.isArray(x.cells)?x.cells:[],120).map(c=>str(c,60))})).filter(x=>x.label)})).filter(m=>m.columns.length&&m.rows.length),
    kits:arr(b.kits,24).map(k=>({kit_name:str(k.kit_name,40),tier:str(k.tier,40),total:str(k.total,20),items:arr(k.items,120).map(i=>({name:str(i.name,60),spec:str(i.spec,60),qty:str(i.qty,10)})).filter(i=>i.name)})).filter(k=>k.items.length),
    single_items:{items:arr(b.single_items?.items,100).map(i=>({name:str(i.name,60),limit:str(i.limit,40),spec:str(i.spec,40),storage:str(i.storage,10),price:str(i.price,12),yield:str(i.yield,16)})).filter(i=>i.name),sale_time:str(b.single_items?.sale_time,60)},
    display:arr(b.display,2).map(d=>({store_type:/主题/.test(str(d.store_type))?'主题店':'常规门店',menu_release:str(d.menu_release,30),display_from:str(d.display_from,30),items:strs(d.items,8,60),image:imgId(d.image)})),
    manual:{note:str(b.manual?.note,60),image:imgId(b.manual?.image)},
    timeline:{nodes:arr(b.timeline?.nodes,24).map(n=>({date:str(n.date,12),weekday:str(n.weekday,4),lines:strs(n.lines,8,40)})).filter(n=>n.date||n.lines.length),launch:{date:str(b.timeline?.launch?.date,12),weekday:str(b.timeline?.launch?.weekday,4)}},
    faq:{materials:str(f.materials,120),kit_name:str(f.kit_name,40),preheat_cutoff:str(f.preheat_cutoff,30),launch_cutoff:str(f.launch_cutoff,30),training_online:str(f.training_online,30),menu_release:str(f.menu_release,30),participation_rule:str(f.participation_rule,400),training_rule:str(f.training_rule,240),materials_rule:str(f.materials_rule,240),extra:arr(f.extra,2).map(x=>({q:str(x.q,60),a:str(x.a,200)})).filter(x=>x.q&&x.a)}
  },confirmed_facts:arr(raw.confirmed_facts,60),pending_confirmations:arr(raw.pending_confirmations||raw.pending,30).map(x=>({field:str(x.field,40),question:str(x.question,200)})).filter(x=>x.field||x.question),conflicts:arr(raw.conflicts,20).map(x=>({field:str(x.field,40),values:strs(x.values,6,100)})),change_summary:Array.isArray(raw.change_summary)?raw.change_summary.map(String).slice(0,20):[]};
}

// 同值相邻合并：['清爽','清爽'] → [{t:'清爽',span:2},null]
function mergeRuns(values,fallback=''){
  const out=[];
  for(let i=0;i<values.length;){let j=i+1;while(j<values.length&&values[j]&&values[j]===values[i])j++;out.push(j-i>1?{t:values[i]||fallback,span:j-i}:values[i]||fallback);for(let k=i+1;k<j;k++)out.push(null);i=j}
  return out;
}
const mergeAll=(values)=>values.length>1&&values[0]&&values.every(v=>v===values[0])?[{t:values[0],span:values.length},...values.slice(1).map(()=>null)]:values.map(v=>v||PENDING);

function productTable(series,items,total){
  const n=items.length;
  return [[{t:`${series}新品-共${total}款`,span:n+1},...items.map(()=>null)],['产品命名',...items.map(x=>x.name)],['制作主料',...items.map(x=>x.ingredients||PENDING)],['浓郁or清爽',...mergeAll(items.map(x=>x.flavor))],['产品规格',...mergeAll(items.map(x=>x.size))]];
}

function mediaTable(m,cols,start){
  const w=cols.length+1,fill=(c)=>[...c,...Array(Math.max(0,w-1-c.length)).fill('')];
  const rows=[[{t:m.title||'自媒体发布规划表',span:w},...Array(w-1).fill(null)],['传播话题',{t:m.topics||PENDING,span:w-1},...Array(w-2).fill(null)],['阶段节奏',...mergeRuns(cols.map(c=>c.phase))],['时间节奏',...mergeRuns(cols.map(c=>c.date))]];
  if(cols.some(c=>c.time))rows.push(['发布时间',...cols.map(c=>c.time)]);
  for(const r of m.rows)rows.push([r.label,...fill(r.cells.slice(start,start+cols.length))]);
  return rows;
}

function faqText(b){
  const f=b.faq,e=v=>`**${v}**`;
  // 固定的是问题，答案必须来自本项目；不补时刻、平台或参与条件。
  const order=[f.participation_rule,
    f.preheat_cutoff?`预热活动名单截止：${e(f.preheat_cutoff)}`:'',
    f.launch_cutoff?`正式上线活动名单截止：${e(f.launch_cutoff)}`:''].filter(Boolean).join('；');
  const lines=[
    'Q：新品制作原料有哪些？',`A：${f.materials?e(f.materials):'上新原料待确认'}`,
    'Q：本次活动上新订购规则有哪些？',`A：${order||'订购与参与规则待确认'}`,
    'Q：关于新品培训相关事宜？',`A：${[f.training_online?`学习任务上线时间：${e(f.training_online)}`:'',f.training_rule].filter(Boolean).join('；')||'培训安排待确认'}`,
    'Q：运营物料什么时候下发？',`A：${[f.menu_release?`物料下发时间：${e(f.menu_release)}`:'',f.materials_rule].filter(Boolean).join('；')||'物料下发安排待确认'}`];
  for(const x of f.extra)lines.push(`Q：${x.q}`,`A：${x.a}`);
  return lines.join('\n');
}

function displayText(d){return `活动菜单、公告预计**${or(d.menu_release)}**下发，物料**${or(d.display_from)}**起门店陈列\n\n陈列标准参考如下：\n${d.items.join('\n')||'陈列清单待确认'}`}

/** @param {any} result @param {string} projectName @param {{imports?:any[],appendix?:boolean}} options */
export function buildPages(result,projectName,{imports=[],appendix=false}={}){
  const {briefing:b}=normalizeBriefing(result),pr=b.project,pages=[];
  const add=(source,title,extra={})=>pages.push({id:'',source,title,fields:{},...extra});
  const short=pr.short_name||String(projectName||'').replace(/(上新)?(项目|方案|营销方案|宣讲会).*$/,'')||PENDING;

  // 开场
  add(1,'品牌封面');
  add(2,'项目封面',{fields:{'3':`${short}上新项目\n宣讲会文件`},fieldLabels:{'3':'封面标题'},boxes:{'3':[100,181,760,176]}});
  add(3,'目录');add(4,'活动概述');

  // 01 活动概述
  const main=b.products.filter(x=>x.tier==='main'),shown=(main.length?main:b.products).slice(0,4);
  const ov={'5':'活动概述','8':`项目等级-${or(pr.level)}`,'16':`主题：${or(pr.theme_title)}${pr.theme_subtitle?'\n'+pr.theme_subtitle:''}`,'17':or(pr.theme_explanation,'主题说明待确认'),'13':'NEW！活动产品','10':`活动时间：${or(pr.launch_date)}正式上线`};
  const slots=['19','20','p3','p4'],ovLabels={'8':'项目等级','16':'活动主题','17':'主题说明','10':'活动时间'};
  const productLine=x=>`${x.name}${x.temps?`（${x.temps}）`:''}\n${x.ingredients||PENDING}`;
  (shown.length?shown:[{name:'新品待确认',ingredients:''}]).forEach((x,i)=>{ov[slots[i]]=productLine(x);ovLabels[slots[i]]=`活动产品 ${i+1}`});
  const overview={fields:ov,fieldLabels:ovLabels,pictures:[{key:'kv',label:'KV 主视觉',imageSourceId:b.kv_image,box:[90,106,229,345]}],extraText:[],boxes:{}};
  if(shown.length>2){
    overview.boxes={'16':[426,122,371,62],'17':[430,188,497,94],'13':[430,286,199,36],'19':[430,324,250,52],'20':[684,324,240,52],'10':[427,448,452,45]};
    overview.extraText=[{key:'p3',from:'19',box:[430,388,250,52]},...(shown.length>3?[{key:'p4',from:'20',box:[684,388,240,52]}]:[])];
  }
  add(5,'活动概述',overview);

  const series=[...new Map(b.products.map(x=>[`${x.series}::${x.tier}`,[x.series,x.tier]])).values()];
  const tips=b.serving_tips.length?`温馨提醒：\n${b.serving_tips.map((t,i)=>`${i+1}、${t.replace(/^\d+[、.．]\s*/,'')}`).join('\n')}`:'';
  let tipsUsed=false;
  for(const [name,tier] of series.length?series:[['新品','main']]){
    const items=b.products.filter(x=>x.series===name&&x.tier===tier);
    for(const group of chunks(items.length?items:[{name:PENDING,ingredients:'',flavor:'',size:''}],3)){
      if(tier==='secondary'){add(7,'上新产品汇总',{fields:{'5':'上新产品汇总'},tables:[{shape:'14',rows:productTable(name,group,items.length),colWeights:[0.8,...group.map(()=>1)]}]});continue}
      // 3 款时加宽表格，图区相应收窄。
      const tw=group.length>2?560:449,px=19+tw+18,w=(955-px)/group.length;
      add(6,'上新产品汇总',{fields:{'5':'上新产品汇总','9':tipsUsed?'':tips},fieldLabels:{'9':'温馨提醒'},tables:[{shape:'25',rows:productTable(name,group,items.length),colWeights:[0.8,...group.map(()=>1)],box:[19,96,tw,327],fontSize:group.length>2?1100:undefined}],
        pictures:group.map((x,i)=>({key:`product${i}`,label:`${x.name} 产品图`,imageSourceId:x.image,box:[px+i*w,60,w-8,360]}))});
      tipsUsed=true;
    }
  }

  // 周边汇总：右侧按分区排图，分区标题和图名都可编辑
  const merchZones=b.merch.zones.flatMap(z=>chunks(z.items,6).map(items=>({...z,items})));
  const merchPages=chunks(merchZones,2);
  if(!merchPages.length&&b.merch.summary.length)merchPages.push([]);
  for(const zones of merchPages){
    const fields={'5':'周边汇总','7':pr.store_scope_label||'适用范围待确认','8':(b.merch.summary.length?b.merch.summary:zones.map(z=>z.title)).join('\n')},labels={'7':'适用范围','8':'周边清单'},pictures=[],extraText=[];
    const rows=[];let row=[],load=0;
    for(const [zi,z] of zones.entries()){const n=z.items.length;if(row.length&&load+n>7){rows.push(row);row=[];load=0}row.push(zi);load+=n}
    if(row.length)rows.push(row);
    const X=288,Y=84,W=644,H=400,rh=H/rows.length;
    rows.forEach((r,ri)=>{
      const total=r.reduce((s,zi)=>s+zones[zi].items.length,0);let x=X;
      for(const zi of r){
        const z=zones[zi],items=z.items,zw=W*items.length/total,y=Y+ri*rh,cw=zw/items.length;
        fields[`z${zi}`]=z.title;labels[`z${zi}`]=`周边分区 ${zi+1}`;extraText.push({key:`z${zi}`,from:'10',box:[x,y,zw,24],align:'ctr'});
        items.forEach((it,j)=>{const k=`z${zi}i${j}`;fields[k]=it.name;labels[k]=`分区 ${zi+1} · 周边 ${j+1}`;extraText.push({key:k,from:'12',box:[x+j*cw,y+rh-26,cw,20],align:'ctr'});pictures.push({key:k,label:it.name,imageSourceId:it.image,box:[x+j*cw+4,y+28,cw-8,rh-60]})});
        x+=zw;
      }
    });
    add(8,'周边汇总',{fields,fieldLabels:labels,pictures,extraText,boxes:{'7':[16,110,250,55],'8':[16,175,255,300]},remove:['10','11','12','16','19','37','38','39','40','49','50','51','52']});
  }

  // 营销节奏
  const r=b.rhythm,hasRhythm=r.phases.length||[...r.store,...r.comms,...r.market.map(m=>m.headline||m.detail),r.comms_channels].some(Boolean);
  if(hasRhythm){
    const ph=[0,1,2].map(i=>r.phases[i]||{name:['活动预热','活动上线','活动长尾'][i],dates:''});
    const fields={'5':'营销节奏','55':'活动阶段','48':'门店动作','58':'传播规划','47':'营销动作','65':'市场',
      '73':`【${ph[0].name}】\n（${or(ph[0].dates)}）`,'74':`【${ph[1].name}】\n（${or(ph[1].dates)}）`,'75':`【${ph[2].name}】\n（${or(ph[2].dates)}）`,
      '50':r.store[0],'61':r.store[1],'54':or(r.comms_channels),'59':r.comms[0],'60':r.comms[1],'69':r.comms[2],
      '66':r.market[0].headline,'67':r.market[1].headline,'68':r.market[2].headline,'70':r.market[0].detail,'76':r.market[1].detail,'71':r.market[2].detail};
    const labels={'73':'预热阶段','74':'上线阶段','75':'长尾阶段','50':'门店动作 · 预热','61':'门店动作 · 上线','54':'传播渠道','59':'营销动作 · 预热','60':'营销动作 · 上线','69':'营销动作 · 长尾','66':'市场 · 预热','67':'市场 · 上线','68':'市场 · 长尾','70':'市场说明 · 预热','76':'市场说明 · 上线','71':'市场说明 · 长尾'};
    const boxes={
      '73':[122,61,182,47],'74':[310,61,433,47],'75':[748,61,174,47],
      '48':[19.5,114,96.8,80],'50':[122.5,114,183.4,80],'61':[309,114,433,80],
      '53':[19.6,198,96.7,40],'58':[19.5,204,96.8,28],'54':[122.5,198,798.4,40],
      '47':[19.6,242,96.8,145],'51':[122.5,242,183.4,145],'49':[309.6,242,433.6,145],'63':[748,242,173.5,145],
      '59':[125,246,178,135],'60':[318,246,420,135],'69':[752,246,165,135],
      '65':[19.6,391,96.8,100],'66':[123,391,182.8,100],'67':[309.7,391,434.2,100],'68':[748.5,391,174.1,100],
      '70':[125,429,178,56],'76':[318,429,420,56],'71':[752,429,165,56]
    },extraText=[];
    fields.st3=r.store[2];labels.st3='门店动作 · 长尾';extraText.push({key:'st3',from:'50',box:[748,114,174,80]});
    add(9,'营销节奏',{fields,fieldLabels:labels,boxes,extraText,remove:['72','8','9','10','11','12','13','14','15','16','17']});
  }

  // 02 活动产品及运营方案：仅章节页
  add(10,'活动产品及运营方案');

  // 03 线上传播
  add(11,'线上传播');
  const tables=[];
  // 按传播表的内容密度拆日期列，一张表占一页；不把长表挤在半页。
  for(const m of b.media_plans){
    const longest=Math.max(0,...m.rows.flatMap(r=>r.cells.map(c=>Array.from(c).length)));
    const maxCols=longest>36?4:longest>20?7:14;
    const per=Math.ceil(m.columns.length/Math.ceil(m.columns.length/maxCols));
    for(const [ci,cols] of chunks(m.columns,per).entries())for(const rows of chunks(m.rows,longest>36?4:8))tables.push({m:{...m,rows},cols,start:ci*per});
  }
  if(!tables.length)add(12,'自媒体发布规划',{fields:{'5':'线上传播'},tables:[{shape:'15',rows:[[{t:'自媒体发布规划表',span:2},null],['传播话题',or(r.comms_channels)],['发布排期','待确认：请补充发布日期、平台与物料']],colWeights:[1,5],box:[51,70,858,160]}],remove:['16']});
  for(const t of tables){
    const rows=mediaTable(t.m,t.cols,t.start);
    add(12,'自媒体发布规划',{fields:{'5':'线上传播'},tables:[{shape:'15',rows,colWeights:[1.7,...t.cols.map(()=>1)],fontSize:t.cols.length>12?900:t.cols.length>8?1000:t.cols.length>4?1200:1400,box:[30,70,900,Math.min(420,Math.max(260,rows.length*36))]}],remove:['16']});
  }

  // 04 订货规则及门店执行
  add(13,'订货规则及门店执行');
  const kitTitle='全家桶订购明细**——最终价格以订货商城为准**';
  for(const k of b.kits.length?b.kits:[{kit_name:`${short}全家桶`,tier:PENDING,total:PENDING,items:[{name:'全家桶组成待确认',spec:'',qty:''}]}]){
    for(const items of chunks(k.items,13)){
      const n=items.length,source=n<=8?15:n<=10?14:n<=11?19:18;
      const rows=[[k.kit_name||`${short}全家桶`,'组成','规格','数量','总价'],...items.map((x,i)=>[i?null:{t:or(k.tier),rowSpan:n},x.name,x.spec||'/',x.qty||PENDING,i?null:{t:or(k.total),rowSpan:n}])];
      add(source,'全家桶订购明细',{fields:{'5':kitTitle},fieldLabels:{'5':'页标题'},tables:[{shape:'14',rows,colWeights:[1.5,2.6,2.6,0.6,0.9],fontSize:n>10?1000:n>6?1200:1600}]});
    }
  }
  const si=b.single_items;
  for(const items of chunks(si.items,9)){
    const rows=[['物料名称','规格（箱）','储存方式','价格\n*最终价格以订货商城为准','应产率'],...items.map(x=>[x.limit?`${x.name}\n*${x.limit.replace(/^\*/,'')}`:x.name,x.spec||'/',x.storage||'/',x.price||PENDING,x.yield||'/']),[{t:si.sale_time||'开售时间待确认',span:5},null,null,null,null]];
    add(22,'订货单链明细',{fields:{'8':'订货单链明细**——最终价格以订货商城为准**'},fieldLabels:{'8':'页标题'},tables:[{shape:'17',rows,colWeights:[2.4,1.6,1,1.3,1],fontSize:items.length<=4?1400:1100}]});
  }
  const normal=b.display.find(d=>d.store_type==='常规门店')||{menu_release:'',display_from:'',items:[],image:''};
  add(23,'门店物料陈列标准',{fields:{'5':'门店物料陈列标准','7':displayText(normal)},fieldLabels:{'7':'陈列说明'},remove:['8','9','10','11'],pictures:[{key:'display',label:'门店陈列效果图',imageSourceId:normal.image,box:[29,100,403,346]}]});
  const theme=b.display.find(d=>d.store_type==='主题店');
  if(theme)add(24,'门店物料陈列标准-主题店',{fields:{'5':'门店物料陈列标准-主题店','15':displayText(theme)},fieldLabels:{'15':'陈列说明'},remove:['16','17','18','19','20','21'],pictures:[{key:'display',label:'主题店陈列效果图',imageSourceId:theme.image,box:[17,131,422,304]}]});
  add(25,'门店执行物料',{fields:{'5':'门店执行物料','14':b.manual.note||'门店执行手册\n以下发链接为准'},fieldLabels:{'14':'说明'},boxes:{'14':[580,245,300,85]},pictures:[{key:'manual',label:'门店执行手册封面',imageSourceId:b.manual.image,box:[197,65,293,415]}]});

  const dateIds=['22','17','27','32'],textIds=['24','19','29','34'];
  const nodes=b.timeline.nodes.length?b.timeline.nodes:[{date:PENDING,weekday:'',lines:['执行节点待确认']}];
  for(const [part,group] of chunks(nodes,4).entries()){
    const tl={'5':'部门协同时间轴','7':'重要节点时间轴'},tlLabels={};
    group.forEach((n,i)=>{tl[dateIds[i]]=`${or(n.date)}${n.weekday?' '+n.weekday:''}`;tl[textIds[i]]=n.lines.join('\n')||PENDING;tlLabels[dateIds[i]]=`节点 ${part*4+i+1} 日期`;tlLabels[textIds[i]]=`节点 ${part*4+i+1} 动作`});
    const ld=b.timeline.launch.date||pr.launch_date;
    tl['14']=`${or(ld)}${b.timeline.launch.weekday?' '+b.timeline.launch.weekday:''}`;tl['12']='活动上线';tlLabels['14']='上线日期';
    add(26,'部门协同时间轴',{fields:tl,fieldLabels:tlLabels});
  }
  add(27,'答疑问题举例',{fields:{'5':'答疑问题举例','12':faqText(b,short)},fieldLabels:{'12':'答疑内容（**文字** 为红色重点）'}});
  add(28,'结束');

  const out=appendix?includeSourcePages(pages,imports):pages;
  return out.map((p,i)=>({...p,id:`slide-${i+1}`,layoutVersion:2}));
}

export function importCalculator(raw){
  const list=raw?.format==='linlee-projects'&&Array.isArray(raw.projects)?raw.projects:raw?.project?[raw.project]:[];
  return list.filter(p=>p&&typeof p.id==='string'&&p.target).map(p=>({id:p.id,name:text(p.target.name||p.name,'未命名项目'),launch:text(p.target.launch,''),calculator:{format:'linlee-projects',project:p}}));
}

const cellText=c=>c==null?'':typeof c==='object'?String(c.t??''):String(c);
export function validatePages(pages){
  if(!Array.isArray(pages)||!pages.length||pages.length>400)throw new Error('页数须在 1–400 页之间。');
  const op=pages.findIndex(p=>p.source===10);
  if(op<0||pages[op+1]?.source!==11)throw new Error('运营方案仅保留章节页，其后必须直接进入线上传播。');
  if(pages.filter(p=>p.source===10).length!==1)throw new Error('运营方案只能保留一个章节页。');
  if(!pages.some(p=>p.source===12))throw new Error('线上传播内容页不可缺失。');
  for(const p of pages){
    if(!Number.isInteger(p.source)||p.source<1||p.source>28)throw new Error('存在不支持的页面模板。');
    if(FIXED_SOURCES.includes(p.source)&&Object.keys(p.fields||{}).some(k=>!(p.source===28&&k==='3'&&p.fields[k]==='THANKS')))throw new Error('章节页不可插入正文。');
    for(const v of Object.values(p.fields||{}))if(typeof v!=='string'||v.length>(p.sourceAppendix?460:1600))throw new Error(`「${p.title}」文字过长，请精简。`);
    for(const t of [...(p.tables||[]),...(p.table?[p.table]:[])])if(!Array.isArray(t.rows)||t.rows.some(r=>!Array.isArray(r)||r.some(c=>cellText(c).length>300)))throw new Error(`「${p.title}」表格文字过长，请精简。`);
  }
  return true;
}
