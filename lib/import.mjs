import JSZip from 'jszip';
import {DOMParser} from '@xmldom/xmldom';
function plainXml(s){const doc=new DOMParser().parseFromString(s,'application/xml');const name=doc.getElementsByTagName('w:p').length?'w:p':'a:p';return Array.from(doc.getElementsByTagName(name)).map(p=>p.textContent).join('\n')}
export async function readMaterial(file){
  if(file.size>20*1024*1024)throw new Error('单个文件请控制在 20 MB 以内。');
  const ext=file.name.split('.').pop().toLowerCase();if(['txt','md'].includes(ext))return file.text();
  if(!['docx','pptx'].includes(ext))throw new Error('目前支持 DOCX、PPTX、TXT、Markdown；PDF 请先复制正文粘贴。');
  const zip=await JSZip.loadAsync(await file.arrayBuffer());
  const parts=ext==='docx'?['word/document.xml']:Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1]));
  const bytes=parts.reduce((s,n)=>s+(zip.files[n]?._data?.uncompressedSize||0),0);
  if(parts.length>200||bytes>12*1024*1024)throw new Error('文档过大，请精简后上传。');
  return (await Promise.all(parts.map(async n=>{const f=zip.file(n);return f?plainXml(await f.async('string')):''}))).join('\n\n');
}
export async function readImage(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('请上传 10 MB 以内的 PNG、JPG 或 WebP 图片。');
  const bitmap=await createImageBitmap(file),scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return {image:canvas.toDataURL('image/png'),imageWidth:canvas.width,imageHeight:canvas.height};
}
export function download(data,name,type){const blob=data instanceof Blob?data:new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
