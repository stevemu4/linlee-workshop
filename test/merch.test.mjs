import test from 'node:test';
import assert from 'node:assert/strict';
import {preset} from '../public/merch/presets.mjs';
import {calculate,approval,distribute} from '../public/merch/core.mjs';
import {mixCases} from '../public/merch/variants.mjs';
import {buildWorkbook} from '../public/merch/excel.mjs';

test('鹅鸭杀确认版：店数、四档套餐价、两项补贴、预算、箱数及件数',()=>{
  const p=preset('peach'),r=calculate(p);
  assert.deepEqual(r.tiers,[316,386,597,456]);assert.deepEqual(r.bundles.map(x=>x.cents),[136629,104429,81029,57629]);
  assert.deepEqual(r.rows.map(x=>x.shipped),[4072,2071,1755,1755,35,35]);assert.deepEqual(r.rows.map(x=>x.units),[148968,20890,351000,175500,1008,1520]);
  assert.deepEqual(r.rows.slice(4).map(x=>x.subsidyCents),[588000,210000]);assert.equal(r.totals.brandCents,402400);assert.equal(r.totals.budgetCents,1200400);assert.match(approval(p,r),/12,004.00元/);
});
test('魔兽 Excel：手动门店、75 箱单链、混装五款、预算按品牌而非所有申领',()=>{
  const p=preset('wow'),r=calculate(p),duck=r.rows[0];
  assert.equal(r.stores,1836);assert.deepEqual(r.tiers,[285,358,563,630]);assert.equal(duck.shipped,2121);assert.equal(duck.boxes,2223);assert.equal(duck.units,80028);
  assert.deepEqual(duck.mix.lines.map(l=>l.quantity),[16000,16000,16028,16000,16000]);assert.equal(r.totals.subsidyCents,300000);assert.equal(duck.brandBoxes,17);assert.equal(duck.otherBoxes,10);
});
test('占比、分配与门店覆盖校验；并列余数按 S/A/B/C，合计始终守恒',()=>{
  assert.deepEqual(distribute(2,[25,25,25,25]),[1,1,0,0]);const p=preset('peach');p.ratios=[25,25,25,24.99];assert.equal(calculate(p).valid,false);
  const w=preset('wow');w.counts[0]++;assert.equal(calculate(w).valid,false);
  for(let i=0;i<130;i++)assert.equal(distribute(i,[16.39,20.63,32.32,30.66]).reduce((a,b)=>a+b,0),i);
});
test('售价待定、确定为零、排除单品与指定补贴数量',()=>{
  const p=preset('peach'),s=p.items[0];s.priceMode='pending';let r=calculate(p);
  assert.equal(r.bundles[0].cents,null);assert.equal(r.totals.budgetCents,null);assert.match(approval(p,r),/预计售价为 待定/);
  s.priceMode='fixed';s.sale=0;r=calculate(p);assert.notEqual(r.bundles[0].cents,null);
  s.inBundle=false;r=calculate(p);assert.equal(r.bundles[0].lines.some(x=>x.sku.id===s.id),false);assert.equal(r.rows[0].shipped,4072);
  p.items[5].subsidyQty=0;r=calculate(p);assert.equal(r.rows[5].subsidyCents,0);
});
test('主题店不重复加总；仅 S 级、指定店、零箱规和非法门店输入',()=>{
  const p=preset('peach');p.items[0].boxes=[1,0,0,0];assert.equal(calculate(p).rows[0].sites,316);
  Object.assign(p.items[0],{scope:'custom',sites:21,perSite:2,siteLabel:'快闪门店'});assert.equal(calculate(p).rows[0].shipped,42);
  p.items[0].pack=0;assert.equal(calculate(p).valid,false);p.items[0].pack=10;p.themes=2000;assert.equal(calculate(p).valid,false);
});
test('混装起订缺口、优先款、单箱多余位和件数守恒',()=>{
  const p=preset('wow');p.items[0].single=20;assert.match(calculate(p).errors.join(),/至少 2223 箱/);
  const m=mixCases([{name:'甲',min:0},{name:'乙',min:2},{name:'丙',min:1}],2,7,5);assert.equal(m.lines.reduce((a,b)=>a+b.quantity,0),35);assert.ok(m.lines.every(x=>x.plusCases>=0&&x.plusCases<=7));
});
test('不把补货和部门申领算进补贴，大货汇总成本允许单列',()=>{
  const p=preset('peach'),s=p.items[4];s.single=99;s.claims[0].boxes=15;
  const r=calculate(p);assert.equal(r.rows[4].subsidyCents,588000);assert.equal(r.rows[2].valueCents,351000*25);
});
test('XLSX 文件、动态 sku 数量、文字输入按数据保存',async()=>{
  const p=preset('peach');p.name='=1+2 & “项目”';p.items=p.items.slice(1,2);
  const blob=buildWorkbook(p);const bytes=Buffer.from(await blob.arrayBuffer());assert.equal(bytes.readUInt32LE(0),0x04034b50);assert.match(bytes.toString('utf8'),/t="inlineStr"/);assert.match(bytes.toString('utf8'),/sheet2.xml/);
});
