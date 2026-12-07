import pics from './example-images.mjs';
import {newItem, emptyPlan} from './core.mjs';
const claim = (dept,boxes,brand=true)=>({dept,boxes,brand});
function item(id,name,short,pack,cost,sale,extra={}) {
  return {...newItem(),id,name,short,pack,cost,sale,image:pics[id]||'',...extra};
}
export function preset(key) {
  if(key==='blank') return emptyPlan('新周边项目');
  if(key==='wow') return {
    ...emptyPlan('抹茶＋石榴（林里×魔兽世界）'),date:'2026-10-16',base:2041,themes:30,
    layout:'wow',ratios:[16.39,20.63,32.32,30.66],mode:'manual',counts:[285,358,563,630],
    items:[
      item('wow','林里魔兽世界联名鸭-01A','联名鸭',36,5.1,6,{boxes:[2,1,1,1],single:75,variants:['巫妖王','希尔瓦娜斯','萨尔','伊利丹','吉安娜'].map(name=>({name,min:16000})),preferred:2,claims:[claim('媒介',5),claim('内容',4),claim('策划',3),claim('公关',5),claim('运营',10,false)]}),
      item('sleeve','杯套','杯套',100,0.19,0.30,{boxes:[2,1,1,1],claims:[claim('品牌',1)]}),
      item('bag','纸袋','纸袋',50,1.08,1.3,{boxes:[2,1,1,1],claims:[claim('品牌',1)]}),
      item('sticker','林里魔兽世界联名车贴-01A','UGC打卡车贴',100,0.77,1,{scope:'theme',subsidy:'unit',subsidyUnit:1,claims:[claim('品牌',2)]})
    ]};
  return {...emptyPlan('桃子（林里×鹅鸭杀）'),date:'2026-08-14',base:1950,themes:35,ratios:[18,22,34,26],
    items:[
      item('goose','林里双面鹅生鸭-01A','联名鸭',36,5.25,6.5,{boxes:[4,3,2,1],single:50,claims:[claim('媒介',2),claim('内容',2),claim('策划',3),claim('公关',3),claim('运营',6,false)]}),
      item('keycap','林里一键换真心-联名键帽-01A','键帽',10,6.56,8.8,{boxes:[2,1,1,1],claims:[claim('媒介',3),claim('内容',3),claim('策划',2),claim('公关',4),claim('运营',6,false)]}),
      item('sleeve','杯套','杯套',200,0.315,0.45,{priceMode:'margin',margin:30,factoryCost:0.25}),
      item('bag','纸袋','纸袋',100,1.15,null,{priceMode:'margin',margin:30,factoryCost:0.9}),
      item('coldcup','林里冻了真心联名冷变杯-01A','冷变杯',28,12,16,{band:'高',scope:'theme',claims:[claim('品牌',1)],subsidy:'unit',subsidyUnit:6}),
      item('card','林里鹅里鸭气联名卡套-01A','联名卡套',40,1.38,1.5,{scope:'theme',claims:[claim('品牌',3)],subsidy:'full'})
    ]};
}
