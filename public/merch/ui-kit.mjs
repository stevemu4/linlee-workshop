export const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const paths={
  file:'<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h8"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', store:'<path d="M3 9l2-5h14l2 5M4 10v10h16V10M9 20v-6h5v6M3 9c0 3 4 3 5 0 1 3 4 3 5 0 1 3 4 3 5 0 1 2 3 2 3 0"/>',
  box:'<path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4l9 5"/>',
  stack:'<path d="M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8h17m0 4h-5v4h5"/>',
  settings:'<path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 3 3 4-5 6 7"/>',
  send:'<path d="m3 11 18-8-7 18-3-7zM11 14 21 3"/>'
};
export const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||'')+'</svg>';
export const button=(act,label,opts={})=>'<button type="button" class="btn '+esc(opts.cls||'')+'" data-action="'+esc(act)+'" '+(opts.disabled?'disabled ':'')+(opts.id?'data-id="'+esc(opts.id)+'"':'')+'>'+(opts.icon?icon(opts.icon):'')+esc(label)+'</button>';
export function field(label,name,value,options={}) {
  const {kind='text',span='',min,step,max,choices}=options,id='f-'+name;
  let input;
  if(choices)input='<select id="'+id+'" name="'+name+'">'+choices.map(([v,t])=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';
  else if(kind==='textarea')input='<textarea id="'+id+'" name="'+name+'">'+esc(value)+'</textarea>';
  else input='<input id="'+id+'" name="'+name+'" type="'+kind+'" value="'+esc(value)+'"'+(min!=null?' min="'+min+'"':'')+(max!=null?' max="'+max+'"':'')+(step!=null?' step="'+step+'"':'')+'>';
  return '<label class="field '+span+'">'+esc(label)+input+'</label>';
}
export function richBody(text) {
  return text.split('\n').map(line=>{
    if(!line)return '<p class="space"><br></p>';
    let safe=esc(line).replace(/(预计售价为 [\d,.]+元|预计售价为 待定|合计补贴 [\d,.]+元|合计占用品牌预算 [\d,.]+元|预计 [\d,]+ 家门店上线)/g,'<b>$1</b>');
    return /^([一二]、)/.test(line)?'<h3>'+safe+'</h3>':'<p>'+safe+'</p>';
  }).join('');
}
export function download(blob,name) {
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
export const safeName=name=>name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,90)||'周边项目';
export async function photoThumbnail(file) {
  if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('请选择 JPG、PNG 或 WebP 图片');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const scale=Math.min(1,420/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.84);
  }finally{URL.revokeObjectURL(url);}
}
