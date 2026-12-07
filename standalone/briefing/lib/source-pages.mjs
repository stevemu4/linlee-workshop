const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
export function importedAssets(imports=[]){return [...new Map(imports.flatMap(x=>x.assets||[]).map(x=>[x.id,x])).values()]}
export function resolvePageImage(page,assets=[]){
 const find=id=>id&&assets.find(x=>x.id===id&&x.image);
 let out=page;
 if(Array.isArray(page.pictures))out={...page,pictures:page.pictures.map(p=>{if(p.image)return p;const a=find(p.imageSourceId);return a?{...p,image:a.image,imageWidth:a.imageWidth,imageHeight:a.imageHeight}:p})};
 if(out.image)return out;const a=find(out.imageSourceId);
 return a?{...out,image:a.image,imageWidth:a.imageWidth,imageHeight:a.imageHeight}:out;
}
// Keep complete source details independently of the model's summary and image choices.
export function sourceAppendix(imports=[]){
 const pages=[],seenImages=new Set();
 const narrative=(content,context)=>{
  // Both character count and paragraph count matter: short list items can
  // overflow a slide well before the 420-character limit is reached.
  let body='',lines=0;
  const flush=()=>{if(body)pages.push({source:27,title:'资料原文',fields:{5:'资料原文',12:body},sourceContext:context,sourceAppendix:true});body='';lines=0};
  for(const paragraph of String(content).split('\n').filter(x=>x.trim()))for(const part of chunks(Array.from(paragraph),420).map(x=>x.join(''))){
   const cost=Math.ceil(Array.from(part).length/44);
   if(body&&(lines+cost>14||Array.from(body).length+Array.from(part).length+1>420))flush();
   body+=(body?'\n':'')+part;lines+=cost;
  }
  flush();
 };
 for(const doc of imports){
  const assets=new Map((doc.assets||[]).map(x=>[x.id,x])),tables=new Map((doc.tables||[]).map(x=>[x.id,x]));let buffer='',context=doc.title;
  const flush=()=>{if(buffer.trim())narrative(buffer.trim(),doc.title+' · '+context);buffer=''};
  const image=id=>{if(seenImages.has(id)||!assets.has(id))return;seenImages.add(id);const a=assets.get(id);pages.push({source:27,title:'原文配图',fields:{5:'原文配图',12:''},layout:'source-image',imageSlot:true,imageSourceId:id,sourceContext:doc.title+' · '+a.context,sourceAppendix:true})};
  for(const block of doc.sourceBlocks||[]){
   if(block.type==='text'){if(buffer.length+block.text.length>420)flush();context=block.title;buffer+=block.text+'\n\n';continue}
   flush();if(block.type==='image'){image(block.assetId);continue}
   const table=tables.get(block.tableId);if(!table||!table.rows?.length)continue;
   const width=Math.max(...table.rows.map(r=>r.length)),details=[],tableImages=new Set();
   const cleaned=table.rows.map((row,ri)=>row.map((value,ci)=>{
    const s=String(value).replace(/\[图片:(img-[a-f0-9]+)(?:；[^\]]*)?\]/g,(_,id)=>{tableImages.add(id);return '[配图见后页]'});
    if(s.length<=24)return s;
    const key=`第${ri+1}行第${ci+1}列`;details.push(`${table.title}｜${key}\n${s}`);return key+'（详见后页）';
   }));
   // Repeat the first column when a wide source table is split horizontally.
   const bands=width<=5?[Array.from({length:width},(_,i)=>i)]:chunks(Array.from({length:width-1},(_,i)=>i+1),4).map(cols=>[0,...cols]);
   for(const cols of bands){const header=cols.map(i=>cleaned[0]?.[i]||'');const body=cleaned.slice(1);const groups=body.length?chunks(body,5):[[]];for(const rows of groups)pages.push({source:14,title:'原始表格',fields:{5:'原始表格 · '+String(table.title).slice(0,22)},table:{shape:'14',uniformColumns:true,rows:[header,...rows.map(r=>cols.map(i=>r[i]||''))]},sourceContext:doc.title+' · '+table.title,sourceAppendix:true})}
   details.forEach(x=>narrative(x,doc.title+' · '+table.title));tableImages.forEach(image);
  }
  flush();for(const a of assets.values())image(a.id);
 }
 return pages;
}
export function includeSourcePages(pages,imports=[]){
 const appendix=sourceAppendix(imports),end=pages.at(-1)?.source===28?pages.pop():null;
 return [...pages,...appendix,...(end?[end]:[])].map((p,i)=>({...p,id:`slide-${i+1}`}));
}
