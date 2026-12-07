import assets from './template-assets.mjs';
import {archive} from './zip.mjs';
import {calculate,grades,ratioLabel,scopeText,skuLabel,approval} from './core.mjs';
export const xlsxMime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const escape=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const cols='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const params="'测算参数'!", main="'大货表'!";
const cash=v=>v==null?'待定':v/100;
function sheetModel() {
  const rows=new Map(), heights=new Map(), merges=[];
  function set(row,col,kind,value,style,formula='') {
    if(!rows.has(row)) rows.set(row,new Map());
    rows.get(row).set(col,{kind,value,style,formula});
  }
  return {rows,heights,merges,text:(r,c,v,s=10)=>set(r,c,'text',v,s),num:(r,c,v,s=14)=>set(r,c,'num',v,s),
    fx:(r,c,f,v,s=14)=>set(r,c,'formula',v,s,f),
    merge:(a,b)=>{if(a!==b) merges.push(a+':'+b);}};
}
function worksheet(s,widths,options={}) {
  const allRows=[...s.rows.keys()].sort((a,b)=>a-b);
  const rowXml=allRows.map(r=>{
    const cells=[...s.rows.get(r)].sort(([a],[b])=>a-b).map(([c,o])=>{
      const attrs=' r="'+cols[c-1]+r+'" s="'+o.style+'"';
      if(o.kind==='text') return '<c'+attrs+' t="inlineStr"><is><t xml:space="preserve">'+escape(o.value)+'</t></is></c>';
      if(o.kind==='formula') {
        const isText=typeof o.value==='string'||o.value==null;
        return '<c'+attrs+(isText?' t="str"':'')+'><f>'+escape(o.formula)+'</f><v>'+escape(o.value)+'</v></c>';
      }
      return o.value==null?'<c'+attrs+'/>':'<c'+attrs+'><v>'+escape(o.value)+'</v></c>';
    }).join('');
    return '<row r="'+r+'"'+(s.heights.has(r)?' ht="'+s.heights.get(r)+'" customHeight="1"':'')+'>'+cells+'</row>';
  }).join('');
  const m=s.merges.length?'<mergeCells count="'+s.merges.length+'">'+s.merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells>':'';
  return xml+'<worksheet xmlns="'+sheetNS+'" xmlns:r="'+office+'"><dimension ref="A1:'+cols[widths.length-1]+allRows.at(-1)+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">'+(options.freeze?'<pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/>':'')+'</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rowXml+'</sheetData>'+m+'<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>'+(options.drawing?'<drawing r:id="rId1"/>':'')+'</worksheet>';
}
const rels=rows=>xml+'<Relationships xmlns="'+pkg+'">'+rows.map(([id,type,target])=>'<Relationship Id="'+id+'" Type="'+office+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
function pictureData(data) {
  if(!data) return null;
  const m=/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if(!m) throw Error('周边图片格式异常，请重新上传。');
  const bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0)), view=new DataView(bytes.buffer);
  let w,h;
  if(m[1]==='png') {w=view.getUint32(16); h=view.getUint32(20);}
  else for(let i=2;i+8<bytes.length;) {
    if(bytes[i]!==255){i++;continue;}
    const tag=bytes[i+1];
    if([192,193,194,195].includes(tag)){h=view.getUint16(i+5);w=view.getUint16(i+7);break;}
    if(tag===255){i++;continue;}
    if(tag===217||tag===218) break;
    const n=view.getUint16(i+2);if(n<2)break;i+=2+n;
  }
  if(!(w>0 && h>0)) throw Error('无法读取周边图片的尺寸。');
  return {bytes,w,h,ext:m[1]};
}
function drawings(images) {
  const draw='http://schemas.openxmlformats.org/drawingml/2006/';
  const content=images.map(({data,row,name},i)=>{
    const factor=Math.min(84/data.w,61/data.h), w=Math.round(data.w*factor*9525),h=Math.round(data.h*factor*9525);
    const x=Math.round((90*9525-w)/2),y=Math.round((68*9525-h)/2);
    return '<xdr:oneCellAnchor><xdr:from><xdr:col>2</xdr:col><xdr:colOff>'+x+'</xdr:colOff><xdr:row>'+(row-1)+'</xdr:row><xdr:rowOff>'+y+'</xdr:rowOff></xdr:from><xdr:ext cx="'+w+'" cy="'+h+'"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+(i+1)+'" name="'+escape(name)+'"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId'+(i+1)+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+w+'" cy="'+h+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>';
  }).join('');
  return xml+'<xdr:wsDr xmlns:xdr="'+draw+'spreadsheetDrawing" xmlns:a="'+draw+'main" xmlns:r="'+office+'">'+content+'</xdr:wsDr>';
}
function inputSheet(p,r) {
  const s=sheetModel();
  s.text(1,1,'门店与分配参数',3);s.merge('A1','G1');
  [['项目',p.name],['在营门店',p.base],['上线率',p.rate/100],['预计上线门店',r.stores],['主题门店',p.themes],['分配方式',p.mode==='manual'?'手动':'按比例']].forEach(([k,v],i)=>{
    const row=i+2;s.text(row,1,k);
    if(row===5)s.fx(row,2,'INT(ROUND(B3*B4,8))',v);
    else if(typeof v==='number')s.num(row,2,v,row===4?98:14);else s.text(row,2,v);
  });
  const tierHeaders=['等级',ratioLabel(p),'向下取整','余数','余数顺序','手动门店数','实际分配'];
  tierHeaders.forEach((v,i)=>s.text(9,i+1,v,5));
  const below=p.ratios.map(v=>Math.floor(r.stores*Math.round(v*100)/10000));
  const mods=p.ratios.map(v=>(r.stores*Math.round(v*100))%10000);
  const rank=[0,1,2,3].sort((a,b)=>mods[b]-mods[a]||a-b);
  grades.forEach((g,i)=>{const a=10+i;
    s.text(a,1,g);s.num(a,2,p.ratios[i]/100,98);s.fx(a,3,'INT(ROUND($B$5*B'+a+',8))',below[i]);
    s.fx(a,4,'ROUND($B$5*B'+a+'-C'+a+',8)',mods[i]/10000);s.fx(a,5,'RANK(D'+a+',$D$10:$D$13,0)+COUNTIF($D$10:D'+a+',D'+a+')-1',rank.indexOf(i)+1);
    s.num(a,6,p.counts[i]);s.fx(a,7,'IF($B$7="手动",F'+a+',C'+a+'+IF(E'+a+'<=$B$5-SUM($C$10:$C$13),1,0))',r.tiers[i]);
  });
  const labels=['序号','铺货范围','指定店数','每店箱数','S 箱/店','A 箱/店','B 箱/店','C 箱/店','补贴方式','每件补贴（元）','指定补贴件数','毛利率','简称','品牌申领（箱）','其他申领（箱）','计补贴件数','补贴（元）','计入等级套餐','指定门店名','大货成本覆盖','周边序号','申领部门','申领箱数','预算归属'];
  labels.forEach((v,i)=>s.text(17,i+1,v,5));s.heights.set(17,34);
  let claimRow=18;
  r.rows.forEach(({sku},i)=>sku.claims.forEach(c=>{s.num(claimRow,21,i+1);s.text(claimRow,22,c.dept);s.num(claimRow,23,c.boxes);s.text(claimRow,24,c.brand?'品牌':'其他');claimRow++;}));
  const lastClaim=Math.max(18,claimRow-1);
  const claimRange=col=>'$'+col+'$18:$'+col+'$'+lastClaim;
  r.rows.forEach((x,i)=>{const a=18+i,m=3+i,u=x.sku;
    s.num(a,1,i+1);s.text(a,2,u.scope==='tier'?'按等级':u.scope==='theme'?'主题门店':'指定门店');
    s.num(a,3,u.sites);s.num(a,4,u.perSite);u.boxes.forEach((v,j)=>s.num(a,5+j,v));
    s.text(a,9,{none:'无',unit:'按件',full:'到店价全补'}[u.subsidy]);s.num(a,10,u.subsidyUnit,12);s.num(a,11,u.subsidyQty);s.num(a,12,u.margin/100,98);s.text(a,13,skuLabel(u));
    for(const [col,tag,n] of [[14,'品牌',x.brandBoxes],[15,'其他',x.otherBoxes]])s.fx(a,col,'SUMIFS('+claimRange('W')+','+claimRange('U')+',A'+a+','+claimRange('X')+',"'+tag+'")',n);
    s.fx(a,16,'IF(I'+a+'="无",0,IF(ISNUMBER(K'+a+'),K'+a+','+main+'K'+m+'*'+main+'I'+m+'))',x.subsidyQty);
    s.fx(a,17,'IF(P'+a+'=0,0,IF(I'+a+'="到店价全补",IF(ISNUMBER('+main+'E'+m+'),ROUND(P'+a+'*'+main+'E'+m+',2),"待定"),ROUND(P'+a+'*J'+a+',2)))',cash(x.subsidyCents),12);
    s.text(a,18,u.inBundle?'是':'否');s.text(a,19,u.siteLabel);s.num(a,20,u.factoryCost??null,12);});
  return s;
}
export function buildWorkbook(p,r=calculate(p)) {
  if(!r.valid) throw Error(r.errors.join('；'));
  const s=sheetModel(), inputs=inputSheet(p,r), images=[];
  const right=p.layout==='wow'?20:21, lower=p.layout==='wow'?2:1, start=3, last=start+r.rows.length-1;
  const h=['项目','周边名称','图片','预估成本\n（到仓）','预估售价\n（到店）','价格定位','应用','参与门店','预估箱规\n（个/箱）','单箱价\n（元/箱）','全家桶\n（箱）','补货单链\n（箱）','部门领用','总箱数\n（箱）','总货量\n（个）','备注'];
  s.text(1,right,'大货数汇总',3);s.merge(cols[right-1]+'1',cols[right+4]+'1');
  h.forEach((v,i)=>s.text(2,i+1,v,i===0?4:i<5?5:6));s.heights.set(2,34);
  ['周边','成本（元）','总货量（个）','总货值（元）','市场承担（品牌申领）',''].forEach((v,i)=>s.text(2,right+i,v,7));s.merge(cols[right+3]+'2',cols[right+4]+'2');
  s.merge('A3','A'+last);
  r.rows.forEach((x,i)=>{const a=start+i,b=18+i,u=x.sku,par=col=>params+col+b;
    s.text(a,1,i===0?p.name+'\n项目汇总':'',9);s.text(a,2,u.name);s.text(a,3,'',11);s.num(a,4,u.cost,12);
    if(u.priceMode==='margin')s.fx(a,5,'IF(AND(ISNUMBER(D'+a+'),ISNUMBER('+par('L')+'),'+par('L')+'>=0,'+par('L')+'<1),D'+a+'/(1-'+par('L')+'),"待定")',x.unitPrice,13);else if(u.priceMode==='pending')s.text(a,5,'待定',13);else s.num(a,5,x.unitPrice,13);
    s.text(a,6,u.band);s.text(a,7,scopeText(u),15);
    const rowsByTier=grades.map((_,j)=>params+'$G$'+(10+j));
    const portions=grades.map((_,j)=>par(cols[4+j]));
    const countT=rowsByTier.map((ref,j)=>'IF('+portions[j]+'>0,'+ref+',0)').join('+');
    const allocated=rowsByTier.map((ref,j)=>ref+'*'+portions[j]).join('+');
    s.fx(a,8,'IF('+par('B')+'="按等级",'+countT+',IF('+par('B')+'="主题门店",'+params+'$B$6,'+par('C')+'))',x.sites,15);
    s.num(a,9,u.pack,16);s.fx(a,10,'IF(ISNUMBER(E'+a+'),ROUND(E'+a+'*I'+a+',2),"待定")',cash(x.boxCents),17);
    s.fx(a,11,'IF('+par('B')+'="按等级",'+allocated+',H'+a+'*'+par('D')+')',x.shipped,18);
    s.num(a,12,u.single,19);s.fx(a,13,par('N')+'+'+par('O'),x.brandBoxes+x.otherBoxes,14);
    s.fx(a,14,'SUM(K'+a+':M'+a+')',x.boxes,18);s.fx(a,15,'N'+a+'*I'+a,x.units,20);
    s.text(a,16,[u.note,u.priceMode==='pending'?'售价待定':''].filter(Boolean).join('\n'),21);
    s.text(a,right,skuLabel(u),22);s.fx(a,right+1,'IF(ISNUMBER('+par('T')+'),'+par('T')+',D'+a+')',u.factoryCost??u.cost,12);s.fx(a,right+2,'O'+a,x.units,23);
    s.fx(a,right+3,'ROUND('+cols[right]+a+'*'+cols[right+1]+a+',2)',cash(x.valueCents),12);
    s.fx(a,right+4,'"部门申领"&'+par('N')+'&"箱"','部门申领'+x.brandBoxes+'箱',25);
    s.fx(a,right+5,'IF('+par('N')+'=0,0,IF(ISNUMBER(J'+a+'),J'+a+'*'+par('N')+',"待定"))',cash(x.brandCents),12);
    const img=pictureData(u.image);if(img)images.push({data:img,row:a,name:u.name});
    s.heights.set(a,img?54:Math.max(30,Math.min(100,16*Math.ceil((u.note||'').length/18))));});
  const summary=last+1, values=r.totals, endCol=cols[right+4], valueCol=cols[right+2];
  const snapshot=approval(p,r);
  s.text(summary,2,'导出时确认话术\n'+snapshot,39);s.merge('B'+summary,'P'+summary);s.heights.set(summary,Math.min(408,Math.max(122,14*(snapshot.split('\n').length+2))));
  [['部门申领费用','IF(COUNT('+endCol+'3:'+endCol+last+')=ROWS('+endCol+'3:'+endCol+last+'),SUM('+endCol+'3:'+endCol+last+'),"待定")',values.brandCents],
   ['补贴费用','IF(COUNT('+params+'Q18:Q'+(17+r.rows.length)+')='+r.rows.length+',SUM('+params+'Q18:Q'+(17+r.rows.length)+'),"待定")',values.subsidyCents],
   ['合计占用品牌预算','IF(COUNT('+endCol+summary+':'+endCol+(summary+1)+')=2,SUM('+endCol+summary+':'+endCol+(summary+1)+'),"待定")',values.budgetCents],
   ['订货总货值','SUM('+valueCol+'3:'+valueCol+last+')',values.valueCents]].forEach(([label,f,v],i)=>{
    const a=summary+i;s.text(a,right,label,3);s.merge(cols[right-1]+a,cols[right+3]+a);s.fx(a,right+5,f,cash(v),12);});
  const section=summary+6;
  ['全家桶等级','周边名称','预估售价（到店）','参与门店','预估箱规（个/箱）','单箱价（元/箱）','全家桶（元）','总货量（个）'].forEach((v,j)=>s.text(section,lower+j,v,42));s.heights.set(section,34);
  let row=section+1;
  for(let j=0;j<4;j++) {
    const group=r.rows.map((v,i)=>({v,i})).filter(({v})=>v.sku.scope==='tier'&&v.sku.inBundle);
    const first=row,lastRow=row+Math.max(1,group.length)-1, qCol=cols[lower+3], fCol=cols[lower+4], dCol=cols[lower+2];
    s.text(first,lower,grades[j],44);s.fx(first,lower+3,params+'G'+(j+10),r.tiers[j],46);
    for(const c of [lower,lower+3,lower+6])s.merge(cols[c-1]+first,cols[c-1]+lastRow);
    s.fx(first,lower+6,'IF(COUNT('+fCol+first+':'+fCol+lastRow+')=ROWS('+fCol+first+':'+fCol+lastRow+'),SUM('+fCol+first+':'+fCol+lastRow+'),"待定")',cash(r.bundles[j].cents),49);
    if(!group.length){s.text(row,lower+1,'未配置');s.num(row,lower+5,0,48);row++;continue;}
    for(const {v,i} of group) {
      const a=i+3,b=i+18,qty=cols[4+j], adjusted='IF(AND('+params+'R'+b+'="是",'+params+'B'+b+'="按等级"),'+params+qty+b+',0)';
      s.fx(row,lower+1,'B'+a,v.sku.name,44);s.fx(row,lower+2,'IF(ISNUMBER(E'+a+'),E'+a+',"待定")',v.unitPrice??'待定',45);
      s.fx(row,lower+4,'I'+a+'*'+adjusted,v.sku.pack*v.sku.boxes[j],47);
      s.fx(row,lower+5,'IF('+qCol+row+'=0,0,IF(ISNUMBER(J'+a+'),J'+a+'*'+adjusted+',"待定"))',v.sku.boxes[j]===0?0:cash(v.boxCents==null?null:v.boxCents*v.sku.boxes[j]),48);
      s.fx(row,lower+7,dCol+'$'+first+'*'+qCol+row,r.tiers[j]*v.sku.pack*v.sku.boxes[j],50);s.heights.set(row,28);row++;}
  }
  for(const [idx,x] of r.rows.entries()) {
    if(!x.mix.lines.length)continue;
    row+=2;s.text(row,1,skuLabel(x.sku)+' · 混装分配',3);s.merge('A'+row,'I'+row);row++;
    ['款式','最低起订（个）','总箱数','每箱保底','款式保底总数','可分上限','余量前件数','最终件数','多放 1 件的箱数'].forEach((v,j)=>s.text(row,j+1,v,5));
    const begin=row+1,end=begin+x.mix.lines.length-1,source=idx+3;
    for(const styleIdx of x.mix.order){const l=x.mix.lines[styleIdx];row++;
      s.text(row,1,l.name);s.num(row,2,l.min);s.fx(row,3,'N'+source,x.boxes);s.fx(row,4,'INT(I'+source+'/ROWS($A$'+begin+':$A$'+end+'))',x.mix.base);
      s.fx(row,5,'C'+row+'*D'+row,x.mix.low);s.fx(row,6,'C'+row+'*ROUNDUP(I'+source+'/ROWS($A$'+begin+':$A$'+end+'),0)',x.mix.high);
      s.fx(row,7,'MAX(B'+row+',E'+row+')',l.initial);
      const used=row===begin?'0':'SUM($H$'+begin+':H'+(row-1)+')-SUM($G$'+begin+':G'+(row-1)+')';
      const possible='AND(SUM($G$'+begin+':$G$'+end+')<=O'+source+',MAX($G$'+begin+':$G$'+end+')<=F'+row+')';
      s.fx(row,8,'IF('+possible+',G'+row+'+MIN(F'+row+'-G'+row+',O'+source+'-SUM($G$'+begin+':$G$'+end+')-('+used+')),"起订不足")',l.quantity,18);
      s.fx(row,9,'IF(ISNUMBER(H'+row+'),H'+row+'-E'+row+',"")',l.plusCases);}
  }
  const widths=[17,31,14,14,14,12,16,13,14,14,14,14,14,15,16,36,3,3,3,3,18,15,17,18,22,18];
  if(right===20){widths.splice(19,1);}
  const styles=assets.style.replace(/<numFmts count="11">/,'<numFmts count="12">').replace('</numFmts>','<numFmt numFmtId="175" formatCode="0.00%"/></numFmts>').replace(/<cellXfs count="98">/,'<cellXfs count="99">').replace('</cellXfs>','<xf numFmtId="175" fontId="0" fillId="4" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>');
  const overrides=[['/xl/workbook.xml','spreadsheetml.sheet.main+xml'],['/xl/styles.xml','spreadsheetml.styles+xml'],['/xl/theme/theme1.xml','theme+xml'],['/xl/worksheets/sheet1.xml','spreadsheetml.worksheet+xml'],['/xl/worksheets/sheet2.xml','spreadsheetml.worksheet+xml']];
  if(images.length)overrides.push(['/xl/drawings/drawing1.xml','drawing+xml']);
  const types=xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/>'+overrides.map(([p,t])=>'<Override PartName="'+p+'" ContentType="application/vnd.openxmlformats-officedocument.'+t+'"/>').join('')+'</Types>';
  const files=[['[Content_Types].xml',types],['_rels/.rels',rels([['rId1','officeDocument','xl/workbook.xml']])],
    ['xl/workbook.xml',xml+'<workbook xmlns="'+sheetNS+'" xmlns:r="'+office+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="大货表" sheetId="1" r:id="rId1"/><sheet name="测算参数" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels',rels([['rId1','worksheet','worksheets/sheet1.xml'],['rId2','worksheet','worksheets/sheet2.xml'],['rId3','styles','styles.xml'],['rId4','theme','theme/theme1.xml']])],
    ['xl/styles.xml',styles],['xl/theme/theme1.xml',assets.theme],['xl/worksheets/sheet1.xml',worksheet(s,widths,{freeze:true,drawing:images.length>0})],
    ['xl/worksheets/sheet2.xml',worksheet(inputs,[20,24,15,15,14,14,15,14,18,17,17,13,21,17,17,16,16,16,18,17,14,18,14,14])]];
  if(images.length) {
    files.push(['xl/worksheets/_rels/sheet1.xml.rels',rels([['rId1','drawing','../drawings/drawing1.xml']])],['xl/drawings/drawing1.xml',drawings(images)],
      ['xl/drawings/_rels/drawing1.xml.rels',rels(images.map((im,i)=>['rId'+(i+1),'image','../media/image'+(i+1)+'.'+im.data.ext]))]);
    images.forEach((im,i)=>files.push(['xl/media/image'+(i+1)+'.'+im.data.ext,im.data.bytes]));
  }
  return archive(files,xlsxMime);
}
