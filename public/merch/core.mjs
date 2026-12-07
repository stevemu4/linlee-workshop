import {mixCases} from './variants.mjs';
export const grades = ['S', 'A', 'B', 'C'];
export const count = value => new Intl.NumberFormat('zh-CN').format(value);
export const money = cents => cents == null ? '待定' : (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const yuan = cents => cents == null ? '待定' : '¥' + money(cents);
export const centsOf = value => Math.round((value + Number.EPSILON * Math.max(value, 1)) * 100);
const total = values => values.reduce((a, b) => a + b, 0);
const amount = (quantity, price) => quantity === 0 ? 0 : price == null ? null : quantity * price;
const knownSum = values => values.some(v => v == null) ? null : total(values);
const isNumeric = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isInteger = n => Number.isSafeInteger(n) && n >= 0;
const isPct = n => isNumeric(n) && n <= 100 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-8;
const hasText = s => typeof s === 'string' && s.trim().length > 0;
export const newId = () => globalThis.crypto?.randomUUID?.() || 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
export function newItem() {
  return { id:newId(), name:'', short:'', image:'', cost:null, priceMode:'fixed', sale:null, margin:30, band:'中', pack:1,
    scope:'tier', boxes:[1,1,1,1], sites:0, perSite:1, siteLabel:'指定门店', single:0, claims:[],
    subsidy:'none', subsidyUnit:0, subsidyQty:null, inBundle:true, note:'', factoryCost:null, variants:[], preferred:0 };
}
export function emptyPlan(name = '') {
  return { version:1, id:newId(), name, date:'', grade:'A', area:'仅大陆门店，不含香港', greeting:'ED哥、兰姐，辛苦看看本次项目的周边大货。', base:null,
    rate:90, ratios:[25,25,25,25], counts:[0,0,0,0], mode:'ratio', themes:0, layout:'peach', note:'', items:[] };
}
export function distribute(seats, ratios) {
  const bp = ratios.map(value => Math.round(value * 100));
  const result = bp.map(value => Math.floor(seats * value / 10000));
  const order = bp.map((value, i) => ({ i, remainder: seats * value % 10000 })).sort((a,b) => b.remainder - a.remainder || a.i - b.i);
  const missing = seats - total(result);
  for (let i=0; i<missing; i++) result[order[i].i]++;
  return result;
}
export function checkConfig(p) {
  const errors = [];
  if (!hasText(p.name)) errors.push('填写项目名称');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date) || !Number.isFinite(Date.parse(p.date)) || new Date(p.date).toISOString().slice(0,10) !== p.date) errors.push('填写有效的上线日期');
  if (!hasText(p.area) || !hasText(p.grade)) errors.push('填写项目级别和铺货范围');
  if (!isInteger(p.base) || p.base < 1 || p.base > 10000000) errors.push('在营门店须为 1 至 1000 万之间的整数');
  if (!isPct(p.rate)) errors.push('上线率须在 0% 至 100% 之间，最多两位小数');
  if (!['ratio','manual'].includes(p.mode)) errors.push('选择分级分配方式');
  if (!Array.isArray(p.ratios) || p.ratios.length !== 4 || !p.ratios.every(isPct) || total(p.ratios.map(n=>Math.round(n*100))) !== 10000) {
    const sum = Array.isArray(p.ratios) && p.ratios.length === 4 && p.ratios.every(isPct)
      ? total(p.ratios.map(n=>Math.round(n*100))) : null;
    errors.push('S/A/B/C 占比须合计 100%' + (sum===null?'':'，当前 '+sum/100+'%，'+(sum<10000?'还差 ':'超出 ')+Math.abs(10000-sum)/100+' 个百分点'));
  }
  const stores = Math.floor(p.base * Math.round(p.rate * 100) / 10000);
  if (!isInteger(p.themes) || p.themes > stores) errors.push('主题店须为整数，且不超过预计上线门店数');
  if (p.mode === 'manual' && (!Array.isArray(p.counts) || p.counts.length !== 4 || !p.counts.every(isInteger) || total(p.counts) !== stores)) {
    const sum = Array.isArray(p.counts) && p.counts.length === 4 && p.counts.every(isInteger) ? total(p.counts) : null;
    errors.push('手动分配的四级门店数须合计 ' + stores + ' 家' + (sum===null?'':'，已填 '+sum+' 家，'+(sum<stores?'还差 ':'超出 ')+Math.abs(stores-sum)+' 家'));
  }
  return errors;
}
export function checkItem(s, stores = Infinity) {
  const errors = [];
  if (!hasText(s.name)) errors.push('填写周边名称');
  if (!isInteger(s.pack) || s.pack < 1) errors.push('箱规须为正整数');
  if (s.factoryCost!=null && !isNumeric(s.factoryCost)) errors.push('大货汇总成本须为非负数');
  const variants=s.variants||[];
  if (!Array.isArray(variants) || variants.length===1 || variants.some(v=>!hasText(v.name)||!isInteger(v.min)) || new Set(variants.map(v=>v.name.trim())).size!==variants.length || (variants.length && (!isInteger(s.preferred)||s.preferred>=variants.length))) errors.push('混装至少填两款不同名称，起订量须为非负整数，并选择余量优先款');
  if (!isNumeric(s.cost)) errors.push('填写非负的到仓单价');
  if (!['fixed','margin','pending'].includes(s.priceMode)) errors.push('选择定价方式');
  if (s.priceMode === 'fixed' && !isNumeric(s.sale)) errors.push('填写到店单价，或选择「售价待定」');
  if (s.priceMode === 'margin' && (!isPct(s.margin) || s.margin >= 100)) errors.push('毛利率须从 0% 到小于 100%');
  if (!['tier','theme','custom'].includes(s.scope)) errors.push('选择铺货门店');
  if (s.scope === 'tier' && (!Array.isArray(s.boxes) || s.boxes.length !== 4 || !s.boxes.every(isInteger))) errors.push('每级门店的箱数须为非负整数');
  if (s.scope !== 'tier' && !isInteger(s.perSite)) errors.push('每店箱数须为非负整数');
  if (s.scope === 'custom' && (!isInteger(s.sites) || s.sites > stores || !hasText(s.siteLabel))) errors.push('填写指定门店名称和数量，店数不能超过上线门店');
  if (!isInteger(s.single)) errors.push('补货单链须为非负整数箱');
  if (!Array.isArray(s.claims) || s.claims.some(c=>!hasText(c.dept) || !isInteger(c.boxes) || typeof c.brand !== 'boolean')) errors.push('每项申领都需要部门名称、非负整数箱数和预算归属');
  if (!['none','unit','full'].includes(s.subsidy)) errors.push('选择补贴方式');
  if (s.subsidy === 'unit' && !isNumeric(s.subsidyUnit)) errors.push('填写每件补贴金额');
  if (s.subsidy !== 'none' && s.subsidyQty != null && !isInteger(s.subsidyQty)) errors.push('指定补贴件数须为非负整数');
  return errors;
}
export function calculate(p) {
  const errors = checkConfig(p);
  const stores = Math.floor(p.base * Math.round(p.rate * 100) / 10000);
  if (!Array.isArray(p.items) || !p.items.length) errors.push('至少添加一件周边');
  const ids = new Set();
  for (const [i,s] of (p.items || []).entries()) {
    if (!hasText(s.id) || ids.has(s.id)) errors.push('周边编号重复或缺失');
    ids.add(s.id);
    errors.push(...checkItem(s,stores).map(e=>(s.short || s.name || '第 ' + (i+1) + ' 件周边') + '：' + e));
  }
  if (errors.length) return { valid:false, errors };
  const tiers = p.mode === 'manual' ? p.counts.slice() : distribute(stores,p.ratios);
  const rows = p.items.map(s => {
    const tiered = s.scope === 'tier';
    const sites = tiered ? total(tiers.map((n,i)=>s.boxes[i] > 0 ? n : 0)) : s.scope === 'theme' ? p.themes : s.sites;
    const shipped = tiered ? total(tiers.map((n,i)=>n*s.boxes[i])) : sites * s.perSite;
    const brandBoxes = total(s.claims.filter(c=>c.brand).map(c=>c.boxes));
    const otherBoxes = total(s.claims.filter(c=>!c.brand).map(c=>c.boxes));
    const boxes = shipped + s.single + brandBoxes + otherBoxes;
    const units = boxes * s.pack;
    const unitPrice = s.priceMode === 'pending' ? null : s.priceMode === 'margin' ? s.cost / (1-s.margin/100) : s.sale;
    const boxCents = unitPrice == null ? null : centsOf(unitPrice * s.pack);
    const subsidyQty = s.subsidy === 'none' ? 0 : s.subsidyQty ?? shipped * s.pack;
    const subsidyUnit = s.subsidy === 'full' ? unitPrice : s.subsidy === 'unit' ? s.subsidyUnit : 0;
    const subsidyCents = subsidyQty === 0 ? 0 : subsidyUnit == null ? null : centsOf(subsidyQty * subsidyUnit);
    const brandCents = amount(brandBoxes,boxCents);
    const valueCents = centsOf(units*(s.factoryCost??s.cost));
    const mix=mixCases(s.variants||[],s.preferred??0,boxes,s.pack);
    return {sku:s, mix, sites, shipped, brandBoxes, otherBoxes, boxes, units, unitPrice, boxCents, subsidyQty, subsidyCents, brandCents, valueCents};
  });
  const mixErrors=rows.filter(x=>x.mix.error).map(x=>skuLabel(x.sku)+'：'+x.mix.error);
  if(mixErrors.length)return {valid:false,errors:mixErrors};
  const bundles = grades.map((g,i) => {
    const lines = rows.filter(r=>r.sku.scope==='tier' && r.sku.inBundle && r.sku.boxes[i]>0);
    return { grade:g, sites:tiers[i], lines, cents:knownSum(lines.map(r=>amount(r.sku.boxes[i],r.boxCents))) };
  });
  const brandCents = knownSum(rows.map(r=>r.brandCents)), subsidyCents = knownSum(rows.map(r=>r.subsidyCents));
  const totals = { boxes:total(rows.map(r=>r.boxes)), units:total(rows.map(r=>r.units)), brandCents, subsidyCents, budgetCents:knownSum([brandCents,subsidyCents]), valueCents:total(rows.map(r=>r.valueCents)) };
  if (rows.some(r=>[r.units,r.boxes,r.valueCents,r.boxCents,r.brandCents,r.subsidyCents].some(n=>n!=null && !Number.isSafeInteger(n))) || Object.values(totals).some(n=>n!=null && !Number.isSafeInteger(n))) return {valid:false,errors:['金额或数量超出可精确计算的范围，请核对输入']};
  return {valid:true,errors:[],stores,tiers,rows,bundles,totals};
}
export function scopeText(s) {
  if(s.scope==='theme') return '主题门店';
  if(s.scope==='custom') return s.siteLabel;
  const sel=grades.filter((_,i)=>s.boxes[i]>0);
  return sel.length===4?'门店':sel.length?sel.join('/')+'级门店':'无常规铺货';
}
export const skuLabel = s => s.short.trim() || s.name;
export const dateCaption = date => Number(date.slice(5,7))+'月'+Number(date.slice(8,10))+'日';
export function ratioLabel(plan) {
  const src=plan.storeSource;
  return src?.mode==='ratio' && plan.mode==='ratio' && src.total===plan.base && Array.isArray(src.ratios) &&
    src.ratios.every((n,i)=>n===plan.ratios[i]) ? '已分级样本占比' : '在营门店占比';
}
export function importedStores(plan) {
  const src=plan.storeSource;
  if(!src || !Array.isArray(src.tiers) || src.tiers.length!==4)return '';
  const count=n=>Number.isSafeInteger(n)?String(n):'未提供';
  return '识图来源：合计 '+count(src.total)+'，S/A/B/C 为 '+src.tiers.map(count).join(' / ')+'，未分级 '+count(src.ungraded)+'。';
}
export function approval(p, r=calculate(p)) {
  if(!r.valid) throw Error(r.errors.join('；'));
  const {rows,totals}=r, price = v => v==null?'待定':money(v)+'元';
  const lines=[p.greeting.trim(),dateCaption(p.date)+p.grade+'级－'+p.name+'项目周边铺货安排，'+p.area+'。','',
    'Q'+Math.ceil(Number(p.date.slice(5,7))/3)+' 按在营门店 '+p.base+' 家为基数，设置 '+p.rate+'% 上线率，预计 '+r.stores+' 家门店上线。',
    '一、门店分级配比','S/A/B/C '+ratioLabel(p)+'为 '+grades.map((g,i)=>g+'='+p.ratios[i]+'%').join('，')+'。'];
  for(const b of r.bundles) {
    const i=grades.indexOf(b.grade); const mix=b.lines.map(x=>skuLabel(x.sku)+'×'+x.sku.boxes[i]+'箱').join('＋');
    lines.push(b.grade+'级门店（'+b.sites+'家）'+(mix?'将匹配：'+mix+'；预计售价为 '+price(b.cents)+'。':'本次未配置全家桶。'));
  }
  lines.push('','二、周边说明');
  const details=[];
  if(p.storeSource)details.push(importedStores(p));
  const single=rows.filter(x=>x.sku.single);
  if(single.length) details.push('补货单链：'+single.map(x=>skuLabel(x.sku)+x.sku.single+'箱').join('、')+'。');
  const pending=rows.filter(x=>x.unitPrice==null);
  details.push('预计售价为周边包材到店价格（无原料价格）。'+(pending.length?pending.map(x=>skuLabel(x.sku)).join('、')+'售价待定。':''));
  for(const x of rows.filter(x=>x.sku.scope!=='tier'||!x.sku.inBundle)) details.push(scopeText(x.sku)+'专供：'+skuLabel(x.sku)+'铺 '+x.sites+' 家，共 '+x.shipped+' 箱，单独列示。');
  const sub=rows.filter(x=>x.sku.subsidy!=='none');
  if(sub.length) details.push('公司补贴：'+sub.map(x=>skuLabel(x.sku)+(x.sku.subsidy==='full'?'按到店价全额补贴':'每件补贴'+x.sku.subsidyUnit+'元')+'，计'+x.subsidyQty+'件').join('；')+'，合计补贴 '+price(totals.subsidyCents)+'。');
  const claims=rows.filter(x=>x.brandBoxes);
  details.push('部门申领（仅品牌预算）：'+(claims.length?claims.map(x=>skuLabel(x.sku)+x.brandBoxes+'箱').join('、'):'无')+'。申领占用 '+price(totals.brandCents)+'，加上补贴，合计占用品牌预算 '+price(totals.budgetCents)+'。');
  for(const x of rows.filter(x=>x.mix.lines.length)) details.push(skuLabel(x.sku)+'混装下单：'+x.mix.lines.map(l=>l.name+' '+count(l.quantity)+'个').join('、')+'，合计 '+count(x.units)+' 个。');
  if(p.note?.trim()) details.push(p.note.trim());
  return lines.concat(details.map((s,i)=>(i+1)+'、'+s)).join('\n').trim();
}
