import JSZip from 'jszip';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
import imageFrames from './image-frames.json' with {type:'json'};
import {validatePages} from './briefing.mjs';
const NS={a:'http://schemas.openxmlformats.org/drawingml/2006/main',p:'http://schemas.openxmlformats.org/presentationml/2006/main',r:'http://schemas.openxmlformats.org/officeDocument/2006/relationships',rel:'http://schemas.openxmlformats.org/package/2006/relationships',ct:'http://schemas.openxmlformats.org/package/2006/content-types'};
const EMU=12700;
const parse=s=>new DOMParser().parseFromString(s,'application/xml');
const xml=n=>new XMLSerializer().serializeToString(n);
const list=(n,name)=>Array.from(n.getElementsByTagName(name));
const first=(n,name)=>n.getElementsByTagName(name)[0];
const direct=(n,name)=>Array.from(n.childNodes||[]).find(x=>x.nodeName===name);
const esc=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
const plain=s=>String(s).replace(/\*\*/g,'');
// 略放宽估算宽度，给 PowerPoint / WPS 的实际换行留余量。
const visualWidth=s=>Array.from(s).reduce((n,c)=>n+(c.charCodeAt(0)<256?0.58:1.06),0);

// 估算在给定框内放得下的最大字号（pt）。中文按 1em、半角按 0.55em 计。
export function fitSize(value,wPt,hPt,max,min,lineSpacing=1.2){
  const w=Math.max(10,wPt-14.4),h=Math.max(8,hPt-7.2);
  for(let sz=max;sz>min;sz-=0.5){const lines=plain(value).split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(visualWidth(l)*sz/w)),0);if(lines*sz*lineSpacing<=h)return sz}
  return min;
}
const lineCount=(value,wPt,sz)=>plain(value).split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(visualWidth(l)*sz/Math.max(10,wPt-14.4))),0);

function findShape(root,id){return list(root,'p:cNvPr').find(x=>x.getAttribute('id')===String(id))?.parentNode?.parentNode;}
const xfrmOf=shape=>direct(direct(shape,'p:spPr')||{},'a:xfrm')||direct(shape,'p:xfrm')||first(shape,'a:xfrm');
function getBox(shape){const x=xfrmOf(shape),o=x&&first(x,'a:off'),e=x&&first(x,'a:ext');return o&&e?[o,e].length&&[+o.getAttribute('x')/EMU,+o.getAttribute('y')/EMU,+e.getAttribute('cx')/EMU,+e.getAttribute('cy')/EMU]:null}
function setBox(shape,[x,y,w,h]){const xf=xfrmOf(shape);if(!xf)return;const o=first(xf,'a:off'),e=first(xf,'a:ext');o.setAttribute('x',String(Math.round(x*EMU)));o.setAttribute('y',String(Math.round(y*EMU)));e.setAttribute('cx',String(Math.round(w*EMU)));e.setAttribute('cy',String(Math.round(h*EMU)))}
function currentSize(shape){const s=list(shape,'a:rPr').find(r=>r.getAttribute('sz'))||list(shape,'a:defRPr').find(r=>r.getAttribute('sz'));return s?Number(s.getAttribute('sz'))/100:18}

// 从模板文字框里取出三种样式：正文、红色重点、问答「Q」行。
function styles(shape){
  const body=first(shape,'p:txBody')||first(shape,'a:txBody');if(!body)return null;
  const runs=list(body,'a:rPr'),red=r=>{const f=direct(r,'a:solidFill'),c=f&&first(f,'a:srgbClr');return !!c&&/^(C00000|FF0000)$/i.test(c.getAttribute('val'))},hl=r=>!!direct(r,'a:highlight');
  const normal=runs.find(r=>!hl(r)&&!red(r))||runs.find(r=>!hl(r))||runs[0]||null;
  const q=runs.find(r=>hl(r)&&!red(r))||null;
  let emph=runs.find(r=>red(r)&&!hl(r))||runs.find(red)||null;
  if(!emph){
    const d=shape.ownerDocument;emph=normal?normal.cloneNode(true):d.createElementNS(NS.a,'a:rPr');emph.setAttribute('b','1');
    for(const f of Array.from(emph.childNodes).filter(n=>n.nodeName==='a:solidFill'))emph.removeChild(f);
    const fill=d.createElementNS(NS.a,'a:solidFill'),c=d.createElementNS(NS.a,'a:srgbClr');c.setAttribute('val','C00000');fill.appendChild(c);
    const ln=direct(emph,'a:ln');emph.insertBefore(fill,ln?ln.nextSibling:emph.firstChild);
  }
  const pPr=list(body,'a:p').map(p=>direct(p,'a:pPr')).find(Boolean)||null,end=first(body,'a:endParaRPr')||null;
  return {body,normal,q,emph,pPr,end};
}
// 支持 **重点** 标记；以「Q：」开头的行使用问答高亮样式。
function setRich(shape,value,{sz,align,lineSpacing}={}){
  const st=styles(shape);if(!st)return;const d=shape.ownerDocument;
  for(const p of list(st.body,'a:p'))p.parentNode.removeChild(p);
  for(const line of String(value).split('\n')){
    const p=d.createElementNS(NS.a,'a:p');
    const pPr=st.pPr?st.pPr.cloneNode(true):align||lineSpacing?d.createElementNS(NS.a,'a:pPr'):null;
    if(pPr){if(align)pPr.setAttribute('algn',align);
      if(lineSpacing){for(const tag of ['a:lnSpc','a:spcBef','a:spcAft'])for(const old of list(pPr,tag))old.parentNode.removeChild(old);const spacing=d.createElementNS(NS.a,'a:lnSpc'),pct=d.createElementNS(NS.a,'a:spcPct');pct.setAttribute('val',String(Math.round(lineSpacing*100000)));spacing.appendChild(pct);pPr.appendChild(spacing)}
      p.appendChild(pPr)}
    const isQ=st.q&&/^Q[：:]/.test(line);
    line.split('**').forEach((seg,i)=>{if(!seg)return;const style=isQ?st.q:i%2?st.emph:st.normal,r=d.createElementNS(NS.a,'a:r');r.appendChild(style?style.cloneNode(true):d.createElementNS(NS.a,'a:rPr'));const t=d.createElementNS(NS.a,'a:t');t.appendChild(d.createTextNode(seg));r.appendChild(t);p.appendChild(r)});
    if(st.end)p.appendChild(st.end.cloneNode(true));
    st.body.appendChild(p);
  }
  if(sz)for(const s of [...list(st.body,'a:rPr'),...list(st.body,'a:endParaRPr')])s.setAttribute('sz',String(Math.round(sz*100)));
}

// 每个文字位置的字号范围与可用高度（pt）。未列出的按模板原字号、原框高约束。
const FIT={
  '2:3':{max:66,min:36,h:190},
  '5:16':{max:24,min:16,h:72},'5:17':{max:12,min:9,h:94},'5:19':{max:12,min:8,h:54},'5:20':{max:12,min:8,h:54},'5:p3':{max:12,min:8,h:54},'5:p4':{max:12,min:8,h:54},'5:10':{max:28,min:16,h:46},'5:8':{max:24,min:16,h:40},
  '6:9':{max:12,min:8,h:72},
  '8:7':{max:32,min:20,h:56},'8:8':{max:16,min:10,h:280,ls:1.2},
  '9:73':{max:14,min:8,h:47,ls:1.1},'9:74':{max:14,min:8,h:47,ls:1.1},'9:75':{max:14,min:8,h:47,ls:1.1},
  '9:48':{max:16,min:10,h:80,ls:1.2},'9:50':{max:14,min:8,h:80,ls:1.15},'9:61':{max:14,min:8,h:80,ls:1.15},'9:st3':{max:14,min:8,h:80,ls:1.15},
  '9:54':{max:12,min:8,h:40,ls:1.1},'9:59':{max:14,min:8,h:135,ls:1.2},'9:60':{max:14,min:8,h:135,ls:1.2},'9:69':{max:14,min:8,h:135,ls:1.2},
  '9:66':{max:14,min:9,h:38,ls:1.1},'9:67':{max:14,min:9,h:38,ls:1.1},'9:68':{max:14,min:9,h:38,ls:1.1},
  '9:70':{max:12,min:8,h:56,ls:1.15},'9:76':{max:12,min:8,h:56,ls:1.15},'9:71':{max:12,min:8,h:56,ls:1.15},
  '23:7':{max:16,min:10,h:300},'24:15':{max:16,min:10,h:330},'25:14':{max:20,min:14,h:60},
  '27:12':{max:18,min:10,h:380,ls:1.8},
};
function fitFor(source,key,shape,box){
  const spec=FIT[`${source}:${key}`]||(/^z\d+$/.test(key)?{max:14,min:9,h:26}:/^z\d+i\d+$/.test(key)?{max:9,min:6,h:22}:null)||{};
  const max=spec.max??currentSize(shape),min=spec.min??Math.max(7,Math.round(max*0.6));
  return {max,min,h:spec.h??(box?box[3]*1.08:400),ls:spec.ls??(source===9?1.75:1.2)};
}

const cellValue=c=>c==null?'':typeof c==='object'?String(c.t??''):String(c);
function fillTable(shape,rows,{colWeights,fontSize,box,uniformColumns=false,strictFit=false}={}){
  const d=shape.ownerDocument,tbl=first(shape,'a:tbl');if(!tbl)throw new Error('模板表格缺失');
  if(box)setBox(shape,box);
  const oldRows=list(tbl,'a:tr'),head=oldRows[0],body=oldRows[1]||head;
  const grid=first(tbl,'a:tblGrid'),cols=list(grid,'a:gridCol');
  const totalW=box?box[2]*EMU:cols.reduce((s,c)=>s+Number(c.getAttribute('w')),0),totalH=box?box[3]*EMU:oldRows.reduce((s,r)=>s+Number(r.getAttribute('h')),0);
  const count=Math.max(...rows.map(r=>r.length));
  let widths;
  if(colWeights?.length===count){const s=colWeights.reduce((a,b)=>a+b,0);widths=colWeights.map(w=>Math.round(totalW*w/s))}
  else if(cols.length===count&&!uniformColumns)widths=cols.map(c=>Number(c.getAttribute('w')));
  else widths=Array(count).fill(Math.round(totalW/count));
  while(grid.firstChild)grid.removeChild(grid.firstChild);
  widths.forEach(w=>{const c=d.createElementNS(NS.a,'a:gridCol');c.setAttribute('w',String(w));grid.appendChild(c)});
  // 合并单元格：{t,span} 横向合并，{t,rowSpan} 纵向合并，被覆盖的位置写 null。
  const cover=rows.map(()=>Array(count).fill(null));
  rows.forEach((r,i)=>{for(let j=0;j<count;j++){const c=r[j];if(c&&typeof c==='object'){const cs=Math.min(c.span||1,count-j),rs=Math.min(c.rowSpan||1,rows.length-i);for(let a=0;a<rs;a++)for(let b=0;b<cs;b++)if(a||b)cover[i+a][j+b]={h:b>0,v:a>0}}}});
  oldRows.forEach(r=>tbl.removeChild(r));
  rows.forEach((values,i)=>{
    const row=(i===0?head:body).cloneNode(true),cells=list(row,'a:tc');
    while(row.firstChild)row.removeChild(row.firstChild);
    row.setAttribute('h',String(Math.floor(totalH/rows.length)));
    for(let j=0;j<count;j++){
      const cell=(cells[j]||cells[cells.length-1]).cloneNode(true);
      for(const attr of ['gridSpan','rowSpan','hMerge','vMerge'])cell.removeAttribute(attr);
      let props=first(cell,'a:tcPr');if(!props){props=d.createElementNS(NS.a,'a:tcPr');cell.appendChild(props)}
      for(const tag of ['a:lnL','a:lnR','a:lnT','a:lnB']){
        for(const old of list(props,tag))old.parentNode.removeChild(old);
        const line=d.createElementNS(NS.a,tag);line.setAttribute('w','6350');
        const fill=d.createElementNS(NS.a,'a:solidFill'),color=d.createElementNS(NS.a,'a:srgbClr');color.setAttribute('val','000000');fill.appendChild(color);line.appendChild(fill);props.insertBefore(line,props.firstChild);
      }
      const v=values[j],cv=cover[i][j];
      if(cv){if(cv.h)cell.setAttribute('hMerge','1');if(cv.v)cell.setAttribute('vMerge','1');setRich(cell,'',{sz:fontSize&&fontSize/100})}
      else{
        if(v&&typeof v==='object'){if(v.span>1)cell.setAttribute('gridSpan',String(Math.min(v.span,count-j)));if(v.rowSpan>1)cell.setAttribute('rowSpan',String(Math.min(v.rowSpan,rows.length-i)))}
        const cs=v&&typeof v==='object'?Math.min(v.span||1,count-j):1,rs=v&&typeof v==='object'?Math.min(v.rowSpan||1,rows.length-i):1;
        const w=widths.slice(j,j+cs).reduce((a,b)=>a+b,0)/EMU,h=totalH/rows.length*rs/EMU;
        const max=fontSize?fontSize/100:currentSize(cell),sz=fitSize(cellValue(v),w,h,max,8,1.1);
        if(strictFit&&lineCount(cellValue(v),w,sz)*sz*1.1>h-7.2)throw new Error(`表格第 ${i+1} 行第 ${j+1} 列文字过多，请精简或拆分后导出；内容未截断。`);
        setRich(cell,cellValue(v),strictFit?{sz,lineSpacing:1.1}:{sz:fontSize&&fontSize/100});
      }
      row.appendChild(cell);
    }
    tbl.appendChild(row);
  });
}

function relNode(doc,id,type,target){const r=doc.createElementNS(NS.rel,'Relationship');r.setAttribute('Id',id);r.setAttribute('Type',NS.r+'/'+type);r.setAttribute('Target',target);doc.documentElement.appendChild(r)}
function addType(doc,name,type){const r=doc.createElementNS(NS.ct,'Override');r.setAttribute('PartName',name);r.setAttribute('ContentType',type);doc.documentElement.appendChild(r)}
const validImage=s=>typeof s==='string'&&s.length<=16*1024*1024&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s);

function pictureNode(doc,id,rid,[x,y,w,h],pic){
  const node=parse(`<root xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}">${imageFrames['6'][0]}</root>`).documentElement.firstChild;
  const nv=first(node,'p:cNvPr');nv.setAttribute('id',String(id));nv.setAttribute('name',`项目图片 ${pic.label||''}`.trim());
  first(node,'a:blip').setAttributeNS(NS.r,'r:embed',rid);
  for(const crop of list(node,'a:srcRect'))crop.parentNode.removeChild(crop);
  // 等比放进图位，不裁切关键信息。
  let bx=[x,y,w,h];
  if(pic.imageWidth&&pic.imageHeight){const k=Math.min(w/pic.imageWidth,h/pic.imageHeight),nw=pic.imageWidth*k,nh=pic.imageHeight*k;bx=[x+(w-nw)/2,y+(h-nh)/2,nw,nh]}
  setBox(node,bx);
  return doc.importNode(node,true);
}
function placeholderNode(doc,id,[x,y,w,h],label){
  const sz=w<90?700:900;
  return doc.importNode(parse(`<p:sp xmlns:p="${NS.p}" xmlns:a="${NS.a}"><p:nvSpPr><p:cNvPr id="${id}" name="待补图位"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x*EMU)}" y="${Math.round(y*EMU)}"/><a:ext cx="${Math.round(w*EMU)}" cy="${Math.round(h*EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="F4F4F4"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="A6A6A6"/></a:solidFill><a:prstDash val="dash"/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="36000" rIns="36000" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="zh-CN" sz="${sz}"><a:solidFill><a:srgbClr val="7F7F7F"/></a:solidFill><a:latin typeface="微软雅黑"/><a:ea typeface="微软雅黑"/></a:rPr><a:t>${esc('待补图 · '+(label||'项目图片'))}</a:t></a:r></a:p></p:txBody></p:sp>`).documentElement,true);
}

// 时间轴：上方节点向上长、下方节点向下长，避免多部门节点被截断。
function layoutTimeline(doc,fields){
  const slots=[{date:'22',text:'24',frame:'23',arrow:'25',up:true,top:136},{date:'17',text:'19',frame:'18',arrow:'20',up:false,bottom:492},{date:'27',text:'29',frame:'28',arrow:'30',extra:'49',up:true,top:136},{date:'32',text:'34',frame:'33',arrow:'35',up:false,bottom:492}];
  for(const s of slots){
    const ids=[s.date,s.text,s.frame,s.arrow,s.extra].filter(Boolean);
    if(!fields[s.date]){for(const id of ids){const sh=findShape(doc,id);if(sh)sh.parentNode.removeChild(sh)}continue}
    const frame=findShape(doc,s.frame),txt=findShape(doc,s.text);if(!frame||!txt)continue;
    const fb=getBox(frame),value=fields[s.text]||'';
    const avail=s.up?fb[1]+fb[3]-s.top:s.bottom-fb[1];
    const sz=fitSize(value,fb[2],avail,12,8,1.25),h=Math.min(avail,lineCount(value,fb[2],sz)*sz*1.25+10);
    const nb=s.up?[fb[0],fb[1]+fb[3]-h,fb[2],h]:[fb[0],fb[1],fb[2],h];
    setBox(frame,nb);setBox(txt,[nb[0],nb[1],nb[2],nb[3]]);setRich(txt,value,{sz,align:'ctr',lineSpacing:1.25});
    const bodyPr=first(txt,'a:bodyPr');if(bodyPr)bodyPr.setAttribute('anchor','ctr');
  }
}

/** @param {any} templateBytes @param {any[]} pages @param {any} options */
export async function createPptx(templateBytes,pages,{projectName='项目宣讲会',sourceNames=[],pending=[],conflicts=[],onProgress}={}){
  validatePages(pages);
  const zip=await JSZip.loadAsync(templateBytes),templates=new Map(),imageNames=new Map();
  for(const p of pages)if(!templates.has(p.source))templates.set(p.source,{slide:await zip.file(`ppt/slides/slide${p.source}.xml`).async('string'),rels:await zip.file(`ppt/slides/_rels/slide${p.source}.xml.rels`).async('string')});
  for(const name of Object.keys(zip.files))if(name.startsWith('ppt/slides/')||name.startsWith('ppt/notesSlides/'))zip.remove(name);
  const presentation=parse(await zip.file('ppt/presentation.xml').async('string'));
  for(const n of [...list(presentation,'p:notesMasterIdLst'),...list(presentation,'p:custShowLst'),...list(presentation,'p:extLst')])n.parentNode.removeChild(n);
  const idList=first(presentation,'p:sldIdLst');while(idList.firstChild)idList.removeChild(idList.firstChild);
  const rels=parse(await zip.file('ppt/_rels/presentation.xml.rels').async('string'));
  for(const r of list(rels,'Relationship'))if(r.getAttribute('Type').endsWith('/slide')||r.getAttribute('Type').endsWith('/notesMaster'))r.parentNode.removeChild(r);
  const ct=parse(await zip.file('[Content_Types].xml').async('string'));
  for(const r of list(ct,'Override'))if(/^\/ppt\/(slides|notesSlides|notesMasters)\//.test(r.getAttribute('PartName')))r.parentNode.removeChild(r);
  for(const [extension,mime] of [['png','image/png'],['jpg','image/jpeg']])if(!list(ct,'Default').some(n=>n.getAttribute('Extension')===extension)){const d=ct.createElementNS(NS.ct,'Default');d.setAttribute('Extension',extension);d.setAttribute('ContentType',mime);ct.documentElement.appendChild(d)}
  const mediaName=image=>{let name=imageNames.get(image);if(!name){name=`project-image-${imageNames.size+1}.${image.startsWith('data:image/jpeg')?'jpg':'png'}`;imageNames.set(image,name);zip.file(`ppt/media/${name}`,image.split(',')[1],{base64:true})}return name};

  for(let i=0;i<pages.length;i++){
    if(onProgress){onProgress({phase:'pages',done:i,total:pages.length,percent:Math.floor(i/pages.length*80)});await new Promise(resolve=>setTimeout(resolve,0))}
    const page=pages[i],tpl=templates.get(page.source),doc=parse(tpl.slide),r=parse(tpl.rels),n=i+1,tree=first(doc,'p:spTree');
    const notes=[`[Sources]`,...sourceNames.map(String),`[/Sources]`,`项目：${projectName}`,`模板参考页：${page.source}`,...(page.sourceContext?[`原文位置：${page.sourceContext}`]:[])];
    if(page.source===4){const title=findShape(doc,'4');if(title)setBox(title,[398.9,185.5,500,104])}
    // 先克隆扩展文字框，再删除不用的模板框（扩展框可能以被删框为样式来源）。
    const extra=new Map();
    (page.extraText||[]).forEach((x,k)=>{const from=findShape(doc,x.from);if(!from)return;const copy=from.cloneNode(true),nv=first(copy,'p:cNvPr');nv.setAttribute('id',String(2000+k));nv.setAttribute('name',`扩展文字 ${x.key}`);setBox(copy,x.box);tree.appendChild(copy);extra.set(x.key,{shape:copy,align:x.align})});
    for(const id of page.remove||[]){const sh=findShape(doc,id);if(sh)sh.parentNode.removeChild(sh)}
    for(const [id,box] of Object.entries(page.boxes||{})){const sh=findShape(doc,id);if(sh)setBox(sh,box)}
    for(const [key,value] of Object.entries(page.fields||{})){
      const ex=extra.get(key),shape=ex?.shape||findShape(doc,key);if(!shape)continue;
      if(page.source===26&&['24','19','29','34'].includes(key)){setRich(shape,value);continue}
      if(page.layoutVersion===2&&page.source===9&&['66','67','68'].includes(key)){const bp=first(shape,'a:bodyPr');if(bp){bp.setAttribute('anchor','t');bp.setAttribute('tIns',String(6*EMU))}}
      const box=getBox(shape),f=fitFor(page.source,key,shape,box);
      const indent=Math.max(0,...list(shape,'a:pPr').map(p=>(Number(p.getAttribute('marL')||0)+Number(p.getAttribute('marR')||0))/EMU));
      const width=box?Math.max(10,box[2]-indent):0;
      if(page.layoutVersion===2&&box){f.h=Math.min(f.h,box[3]);if(page.source===2&&key==='3'){f.max=Math.min(f.max,(width-20)/Math.max(1,...plain(value).split('\n').map(visualWidth)));f.min=Math.min(f.min,f.max)}}
      const sz=box?fitSize(value,width,f.h,f.max,f.min,f.ls):undefined;
      if(page.layoutVersion===2&&!page.sourceAppendix&&box&&lineCount(value,width,sz)*sz*f.ls>f.h-5)throw new Error(`「${page.title}」的「${page.fieldLabels?.[key]||key}」文字过多，请精简后导出；内容未截断。`);
      setRich(shape,value,{sz:FIT[`${page.source}:${key}`]||sz<f.max||ex?sz:undefined,align:ex?.align||(page.source===9&&['73','74','75','70','71','76'].includes(key)?'ctr':undefined),lineSpacing:f.ls});
    }
    if(page.source===26)layoutTimeline(doc,page.fields||{});
    // 旧版附录页：原文页自动调字号。
    if(page.sourceAppendix&&page.source===27&&page.layout!=='source-image'){
      const shape=findShape(doc,'12'),value=String(page.fields?.['12']||'').split('\n').filter(x=>x.trim()).join('\n');
      const lines=value.split('\n').reduce((s,line)=>s+Math.max(1,Math.ceil(Array.from(line).length/48)),0),size=Math.min(18,Math.max(12,Math.floor(295/Math.max(1,lines)/1.2)));
      setRich(shape,value,{sz:size,lineSpacing:1.2});for(const s of [...list(shape,'a:rPr'),...list(shape,'a:endParaRPr')])s.setAttribute('b','0');
    }
    for(const table of [...(page.tables||[]),...(page.table?[page.table]:[])]){try{fillTable(findShape(doc,table.shape),table.rows,{...table,strictFit:page.layoutVersion===2&&!page.sourceAppendix})}catch(e){throw new Error(`第 ${i+1} 页「${page.title}」：${e.message}`)}}

    // 图片：新版按 pictures 逐个放置；缺图时放虚线占位框。
    const pictures=page.pictures||(page.imageSlot?[{key:'legacy',label:page.title,image:page.image,imageWidth:page.imageWidth,imageHeight:page.imageHeight,imageSourceId:page.imageSourceId,legacy:true}]:[]);
    pictures.forEach((pic,k)=>{
      let box=pic.box;
      if(pic.legacy){
        if(page.layout==='source-image'){const caption=findShape(doc,'12'),cb=caption&&getBox(caption);box=cb||[60,80,840,400];if(caption){setRich(caption,String(page.sourceContext||'原文配图').slice(0,64),{sz:14});setBox(caption,[box[0],63,box[2],35])}}
        else{const frame=imageFrames[String(page.source)]?.[0];if(!frame)return;const o=frame.match(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"/);if(!o)return;box=o.slice(1).map(v=>Number(v)/EMU)}
      }
      if(!box)return;
      if(pic.image&&!validImage(pic.image))throw new Error('图片格式无效，请重新上传。');
      if(pic.image){const rid=`rIdImg${k+1}`;relNode(r,rid,'image',`../media/${mediaName(pic.image)}`);tree.appendChild(pictureNode(doc,900+k,rid,box,pic));notes.push(`图片「${pic.label||pic.key}」${pic.imageSourceId?'取自原方案配图，正式执行图请核对':'为人工上传'}`)}
      else{tree.appendChild(placeholderNode(doc,900+k,box,pic.label));notes.push(`待补图：${pic.label||pic.key}`)}
    });

    if(i===0)notes.push(...pending.map(x=>`待确认：${x.field||''} ${x.question||''}`),...conflicts.map(x=>`冲突：${x.field||''} ${(x.values||[]).join(' / ')}`));
    const notesXml=`<?xml version="1.0" encoding="UTF-8"?><p:notes xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${notes.map(t=>`<a:p><a:r><a:t>${esc(t)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
    zip.file(`ppt/notesSlides/notesSlide${n}.xml`,notesXml);
    zip.file(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`,`<Relationships xmlns="${NS.rel}"><Relationship Id="rId1" Type="${NS.r}/slide" Target="../slides/slide${n}.xml"/></Relationships>`);
    relNode(r,'rIdSourceNotes','notesSlide',`../notesSlides/notesSlide${n}.xml`);
    zip.file(`ppt/slides/slide${n}.xml`,xml(doc));zip.file(`ppt/slides/_rels/slide${n}.xml.rels`,xml(r));
    const id=presentation.createElementNS(NS.p,'p:sldId');id.setAttribute('id',String(255+n));id.setAttributeNS(NS.r,'r:id',`rIdExport${n}`);idList.appendChild(id);
    relNode(rels,`rIdExport${n}`,'slide',`slides/slide${n}.xml`);
    addType(ct,`/ppt/slides/slide${n}.xml`,'application/vnd.openxmlformats-officedocument.presentationml.slide+xml');
    addType(ct,`/ppt/notesSlides/notesSlide${n}.xml`,'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml');
  }
  zip.file('ppt/presentation.xml',xml(presentation));zip.file('ppt/_rels/presentation.xml.rels',xml(rels));zip.file('[Content_Types].xml',xml(ct));
  const app=zip.file('docProps/app.xml');if(app){const d=parse(await app.async('string'));const slides=first(d,'Slides');if(slides)slides.textContent=String(pages.length);for(const tag of ['TitlesOfParts','HeadingPairs'])for(const n of list(d,tag))n.parentNode.removeChild(n);zip.file('docProps/app.xml',xml(d))}
  onProgress?.({phase:'zip',percent:80});
  return zip.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6}},meta=>onProgress?.({phase:'zip',percent:80+meta.percent*.2}));
}
