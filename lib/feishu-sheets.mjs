// Embedded Sheet tokens identify one worksheet; do not scan unrelated tabs.
export function parseSheetToken(value){
 const m=String(value||'').match(/^([A-Za-z0-9]{10,128})_([A-Za-z0-9]{1,32})$/);
 if(!m)throw new Error('无法识别内嵌电子表格标识');return {spreadsheet:m[1],sheet:m[2]};
}
export function columnName(n){let s='';for(;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s}
export function sheetCell(value,images,context){
 if(value===null||value===undefined)return '';
 if(typeof value==='number'||typeof value==='boolean'||typeof value==='string')return String(value);
 if(Array.isArray(value))return value.map(x=>sheetCell(x,images,context)).join('');
 if(['image','embed-image'].includes(value.type)&&/^[A-Za-z0-9]{10,128}$/.test(value.fileToken||value.token||'')){
  const fileToken=value.fileToken||value.token;images.push({fileToken,context});return `[表格图片:${fileToken}]`;
 }
 if(['mention','mention_user'].includes(value.type))return value.text||value.name||'[提及成员]';
 return String(value.text??value.value??value.link??'');
}
export async function readEmbeddedSheet(block,api){
 const ref=parseSheetToken(block.sheet.token),metadata=await api(`/sheets/v3/spreadsheets/${ref.spreadsheet}/sheets/query`);
 const sheet=metadata.sheets?.find(s=>s.sheet_id===ref.sheet);if(!sheet)throw new Error('内嵌工作表不存在');
 const rowCount=Number(sheet.grid_properties?.row_count||block.sheet.row_size||0),colCount=Number(sheet.grid_properties?.column_count||block.sheet.column_size||0);
 if(!rowCount||!colCount||rowCount>2000||colCount>100||rowCount*colCount>50000)throw new Error('内嵌工作表超过 2,000 行、100 列或 50,000 单元格的读取上限');
 const values=[],images=[];let revision;
 for(let start=1;start<=rowCount;start+=200){
  const range=`${ref.sheet}!A${start}:${columnName(colCount)}${Math.min(start+199,rowCount)}`;
  const q=new URLSearchParams({valueRenderOption:'FormattedValue',dateTimeRenderOption:'FormattedString'});
  const d=await api(`/sheets/v2/spreadsheets/${ref.spreadsheet}/values/${encodeURIComponent(range)}?${q}`);
  const nextRevision=d.revision??d.valueRange?.revision;if(revision!==undefined&&nextRevision!==undefined&&revision!==nextRevision)throw new Error('电子表格在读取期间发生修改，请重新读取');revision=nextRevision;
  const rows=d.valueRange?.values||[];
  for(let offset=0;offset<Math.min(200,rowCount-start+1);offset++)values.push(Array.from({length:colCount},(_,col)=>sheetCell(rows[offset]?.[col],images,`${sheet.title||'内嵌表格'} ${columnName(col+1)}${start+offset}`)));
 }
 for(const merge of sheet.merges||[]){const y=merge.start_row_index,x=merge.start_column_index,value=values[y]?.[x];if(!value)continue;for(let r=y;r<Math.min(values.length,merge.end_row_index);r++)for(let c=x;c<Math.min(colCount,merge.end_column_index);c++)if(!values[r][c])values[r][c]=value}
 // Trim only empty trailing space; internal empty rows/cells preserve positions.
 while(values.length&&!values.at(-1).some(Boolean))values.pop();
 let width=0;for(const row of values)for(let i=0;i<row.length;i++)if(row[i]!=='')width=Math.max(width,i+1);
 let imageWarning;try{const floating=await api(`/sheets/v3/spreadsheets/${ref.spreadsheet}/sheets/${ref.sheet}/float_images/query`);for(const img of floating.items||[])if(/^[A-Za-z0-9]{10,128}$/.test(img.float_image_token||''))images.push({fileToken:img.float_image_token,context:`${sheet.title||'内嵌表格'} 浮动图片 ${img.range||''}`,floating:true})}catch{imageWarning='内嵌表格的浮动图片未能读取，请核对原表。'}
 return {imageWarning,title:sheet.title||'内嵌电子表格',rows:values.map(r=>r.slice(0,width)),images,merges:sheet.merges||[],revision};
}
