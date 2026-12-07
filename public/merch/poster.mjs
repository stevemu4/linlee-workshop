import {count,money,skuLabel,scopeText} from './core.mjs';
function wrap(ctx,text,width) {
  const lines=[];let line='';
  for(const ch of String(text)) {
    if(ch==='\n' || (line && ctx.measureText(line+ch).width>width)) {lines.push(line);line='';}
    if(ch!=='\n') line+=ch;
  }
  lines.push(line);return lines;
}
const font=(size,weight=450)=>weight+' '+size+'px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const getImage=src=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('无法生成商品配图，请重新上传图片'));img.src=src;});
export async function summaryImages(p,r) {
  const headers=['周边名称','图片','成本／件','售价／件','应用','参与门店','箱规','单箱价','全家桶','补货单链','部门领用','总箱数','总货量','备注'];
  const widths=[238,80,89,89,99,90,74,95,89,84,86,96,118,180], margin=30;
  const full=widths.reduce((a,b)=>a+b,0)+margin*2, output=[];
  for(let offset=0;offset<r.rows.length;offset+=16){
    const rows=r.rows.slice(offset,offset+16),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    ctx.font=font(15);
    const detail=rows.map(({sku:s,unitPrice,sites,boxCents,shipped,brandBoxes,otherBoxes,boxes,units})=>[
      s.name,'',s.cost.toFixed(2),unitPrice==null?'待定':unitPrice.toFixed(2),scopeText(s),count(sites),count(s.pack),money(boxCents),count(shipped),count(s.single),count(brandBoxes+otherBoxes),count(boxes),count(units),s.note||'—']);
    const heights=detail.map(cells=>Math.max(65,...cells.map((v,i)=>wrap(ctx,v,widths[i]-16).length*21+16)));
    const height=150+heights.reduce((a,b)=>a+b,0)+56;
    canvas.width=full*1.5;canvas.height=height*1.5;ctx.scale(1.5,1.5);
    ctx.fillStyle='#F2F5F1';ctx.fillRect(0,0,full,height);
    ctx.fillStyle='#16241b';ctx.font=font(26,700);ctx.fillText(p.name+' · 周边大货表',margin,45);
    ctx.font=font(16);ctx.fillStyle='#526459';ctx.fillText(p.date+'　'+p.grade+'级　｜　上线 '+count(r.stores)+' 家　｜　'+p.area,margin,76);
    const top=99;let x=margin;
    headers.forEach((v,i)=>{ctx.fillStyle='#8EE085';ctx.fillRect(x,top,widths[i],50);ctx.strokeStyle='#93AA83';ctx.strokeRect(x,top,widths[i],50);ctx.fillStyle='#173524';ctx.font=font(15,700);ctx.textAlign='center';ctx.fillText(v,x+widths[i]/2,top+30);x+=widths[i];});
    let y=top+50;
    for(let n=0;n<rows.length;n++){
      x=margin;const h=heights[n];
      for(let i=0;i<widths.length;i++){
        const w=widths[i];ctx.fillStyle=i===13?'#fff':'#FAF1D1';ctx.fillRect(x,y,w,h);ctx.strokeStyle='#B9B7A1';ctx.strokeRect(x,y,w,h);
        if(i===1 && rows[n].sku.image){const img=await getImage(rows[n].sku.image),scale=Math.min((w-10)/img.width,(h-10)/img.height);ctx.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale);}
        else {ctx.font=font(15,i===11||i===12?650:450);ctx.fillStyle=[3,8,11].includes(i)?'#AA4237':'#24342B';
          const segments=wrap(ctx,detail[n][i],w-16);ctx.textAlign=i===0||i===13?'left':'center';
          segments.forEach((t,l)=>ctx.fillText(t,x+(ctx.textAlign==='left'?8:w/2),y+(h-(segments.length-1)*21)/2+5+l*21));}
        x+=w;
      }y+=h;
    }
    ctx.font=font(15,600);ctx.fillStyle='#314C39';ctx.textAlign='left';ctx.fillText('品牌申领 '+money(r.totals.brandCents)+' 元　＋　补贴 '+money(r.totals.subsidyCents)+' 元　｜　品牌预算 '+money(r.totals.budgetCents)+' 元',margin,y+31);
    ctx.textAlign='right';ctx.fillText((offset/16+1)+' / '+Math.ceil(r.rows.length/16),full-margin,y+31);
    output.push(await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('无法生成图片')),'image/png')));
  }
  return output;
}
