/* 方案 / 复盘分别存到项目；关键词摘录保留原句，不修改计算或自动补入导出。 */
const FS={pending:null,doc:null,project:null,kind:null,timer:null,analysis:null,aiController:null,aiRun:0};
function fsStatus(s){$('#fsStatus').textContent=s}
function fsClear(){
  FS.aiRun++;FS.aiController?.abort();FS.aiController=null;FS.analysis=null;
  $('#fsAnalyze').disabled=false;$('#fsAnalyzeCancel').hidden=true;
  clearInterval(FS.timer);FS.timer=null;FS.pending=null;FS.doc=null;FS.project=null;FS.kind=null;
  $('#fsPreview').hidden=true;$('#fsUrl').value='';$('#fsText').value='';$('#fsTables').innerHTML='';$('#fsNotes').innerHTML='';$('#fsWarnings').textContent='';$('#fsRead').disabled=false;$('#fsKind').disabled=false;
}
function fsSaved(){
  const list=fsSanitizeSources(projActive()?.documents);
  $('#fsSaved').innerHTML=['plan','review'].map(kind=>{const s=list.find(x=>x.kind===kind);return `<button class="btn sm" type="button" data-fs-saved="${kind}">${kind==='plan'?'方案':'复盘'} · ${s?esc(s.document.title):'未读取'}</button>`}).join('');
}
function fsShow(){if(!projActive()){toast('先新建或打开一个项目');return}$('#fsPanel').hidden=false;fsSaved();$('#fsPanel').scrollIntoView({block:'start'});$('#fsUrl').focus()}
function fsPreview(doc,kind,notes=fsExtract(doc),analysis=null){
  FS.analysis=fsCleanAnalysis(analysis);fsAnalysisInfo();
  FS.doc=doc;FS.kind=kind;FS.project=PROJ.activeId;$('#fsKind').value=kind;$('#fsUrl').value=doc.url;
  $('#fsPreview').hidden=false;$('#fsTitle').textContent=(kind==='plan'?'方案 · ':'复盘 · ')+doc.title;$('#fsText').value=doc.text;$('#fsSource').href=doc.url;
  $('#fsWarnings').textContent=[...(doc.readAt?['读取时间：'+doc.readAt]:[]),...doc.warnings,...(doc.imageCount?[`文中有 ${doc.imageCount} 张图片，图片里的文字和数据尚未读取。`]:[])].join('\n');
  $('#fsNotes').innerHTML=FS_CATEGORIES.map(([key,label])=>`<details class="fold" open><summary>${esc(label)}</summary><textarea class="inp" data-fs-note="${key}" maxlength="6000" rows="4" aria-label="${esc(label)}" placeholder="未找到相关原句，可核对原文后补充">${esc(notes[key]||'')}</textarea></details>`).join('');
  $('#fsTables').innerHTML=doc.tables.map(t=>`<details class="fold"><summary>${esc(t.title)} · ${t.rows.length} 行</summary><div class="scroll"><table><tbody>${t.rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')}</tbody></table></div></details>`).join('');
}
$('#fsOpen').onclick=fsShow;
$('#fsClose').onclick=()=>{$('#fsPanel').hidden=true};
$('#fsSaved').onclick=e=>{
  const kind=e.target.closest('[data-fs-saved]')?.dataset.fsSaved;if(!kind)return;
  fsClear();$('#fsKind').value=kind;const s=fsSanitizeSources(projActive()?.documents).find(s=>s.kind===kind);
  if(s){fsPreview(s.document,kind,s.notes,s.analysis);fsStatus('已打开保存的资料；修改摘录后请再点保存。')}else{$('#fsUrl').value='';fsStatus('粘贴这份资料的飞书链接。')}
};
$('#fsKind').onchange=()=>{fsClear();$('#fsUrl').value='';fsStatus('粘贴这份资料的飞书链接。')};
$('#fsRead').onclick=()=>{
  if(!projActive())return;
  let url;try{url=fsDocumentUrl($('#fsUrl').value)}catch(e){fsStatus(e.message);return}
  const kind=$('#fsKind').value;fsClear();const id=crypto.randomUUID(),popup=window.open(FS_ORIGIN+'/calculator-reader.html#'+id,'linlee-feishu-'+id,'popup,width=620,height=780');
  if(!popup){fsStatus('浏览器拦住了读取窗口，请允许弹窗后重试。');return}
  $('#fsUrl').value=url;FS.project=PROJ.activeId;FS.kind=kind;FS.pending={id,popup,url,started:Date.now()};$('#fsRead').disabled=true;$('#fsKind').disabled=true;
  fsStatus('在新窗口登录并连接飞书，再点击“读取文档”。如果登录后回到工作坊，请回这里重新读取。');
  FS.timer=setInterval(()=>{
    const p=FS.pending;if(!p)return;
    if(p.popup.closed||Date.now()-p.started>10*60*1000){fsClear();fsStatus('读取窗口已关闭或等待超时，可以重试。');return}
    try{p.popup.postMessage({type:'linlee-feishu-request',id:p.id,url:p.url},FS_ORIGIN)}catch{fsClear();fsStatus('无法连接读取窗口，请重试。')}
  },1000);
};
window.addEventListener('message',e=>{
  if(!fsAcceptMessage(e,FS.pending))return;
  const p=FS.pending;clearInterval(FS.timer);FS.timer=null;FS.pending=null;$('#fsRead').disabled=false;$('#fsKind').disabled=false;
  if(FS.project!==PROJ.activeId){fsClear();fsStatus('项目已切换，未载入这份资料。');return}
  try{
    if(e.data.error)throw Error(String(e.data.error));
    const doc=fsCleanDocument(e.data.document);if(doc.url!==p.url)throw Error('返回的文档与本次链接不一致。');
    fsPreview(doc,FS.kind);fsStatus(`已读取 ${doc.text.length.toLocaleString()} 字、${doc.tables.length} 张表。核对摘录后保存。`);
  }catch(err){fsStatus('读取失败：'+err.message)}
});
$('#fsSave').onclick=()=>{
  const me=projActive();if(!me||!FS.doc||FS.project!==me.id)return;
  if(!projFlush()){fsStatus('先处理项目保存失败或版本冲突。');return}
  const current=projActive(),notes=Object.fromEntries($$('[data-fs-note]').map(el=>[el.dataset.fsNote,el.value]));
  current.documents=[...fsSanitizeSources(current.documents).filter(s=>s.kind!==FS.kind),{kind:FS.kind,document:FS.doc,notes,analysis:FS.analysis}];
  if(projFlush()){fsSaved();fsStatus(LS.memory?'仅留在当前页面，浏览器不允许保存；请先备份项目。':'已保存到当前项目。刷新可恢复；尚未写入导出文档。')}else fsStatus('资料还没保存成功，请处理存储或版本冲突后重试。');
};
$('#fsRemove').onclick=()=>{
  const me=projActive();if(!me||FS.project!==me.id)return;
  if(!projFlush()){fsStatus('先处理项目保存失败或版本冲突。');return}
  projActive().documents=fsSanitizeSources(projActive().documents).filter(s=>s.kind!==FS.kind);
  if(projFlush()){fsClear();fsSaved();fsStatus('已移除该类项目资料，飞书原文未改动。')}else fsStatus('移除未保存成功，请处理保存问题后重试。');
};
$('#fsCopy').onclick=()=>{if(FS.doc)copy(FS.doc.text,'飞书正文')};
window.addEventListener('pagehide',fsClear);

$('#fsToDoc').onclick=()=>{
  if(!FS.doc||FS.project!==PROJ.activeId)return;
  try{
    const notes=Object.fromEntries($$('[data-fs-note]').map(el=>[el.dataset.fsNote,el.value]));
    const tables=FS.doc.tables.map(t=>t.title+'\n'+t.rows.map(r=>r.join(' | ')).join('\n')).join('\n\n');
    const checked=FS_CATEGORIES.map(([k,label])=>notes[k]?.trim()?label+'：\n'+notes[k].trim():'').filter(Boolean).join('\n\n');
    docAddSource({title:FS.doc.title,url:FS.doc.url,kind:FS.kind==='review'?'last':'next',text:FS.doc.text+(tables?'\n\n【原文表格】\n'+tables:'')+(checked?'\n\n【用户核对摘录】\n'+checked:'')});
    projSchedule();$('#fsPanel').hidden=true;showTab('calc');$('#docCard').open=true;renderDocAgent();$('#docCard').scrollIntoView({block:'start'});
    docStatus('已加入目标文档资料。点击“AI 补写空位”才会发送给 DeepSeek。');
  }catch(e){fsStatus(e.message)}
};

function fsAnalysisInfo(){
 const a=FS.analysis;
 $('#fsAnalysisInfo').textContent=a?['已由公司 DeepSeek 分析 · 请核对后保存。',...(a.missing.length?['待补：'+a.missing.join('；')]:[]),...(a.conflicts.length?['待核对：'+a.conflicts.join('；')]:[])].join('\n'):'当前为关键词摘录；点击 AI 分析，由公司 DeepSeek 理解资料、整理周边和数据。';
}
$('#fsAnalyze').onclick=async()=>{
 if(!FS.doc||FS.project!==PROJ.activeId||FS.aiController)return;
 const project=PROJ.activeId,doc=FS.doc,kind=FS.kind,baseline=$$('[data-fs-note]').map(el=>el.value).join('\n'),run=++FS.aiRun;
 const controller=new AbortController();FS.aiController=controller;$('#fsAnalyze').disabled=true;$('#fsAnalyzeCancel').hidden=false;
 fsStatus('已打开公司 AI 分析窗口；首次使用请登录工作坊。');
 try{
  const text=doc.text+'\n\n'+doc.tables.map(t=>t.title+'\n'+t.rows.map(r=>r.join(' | ')).join('\n')).join('\n\n');
  if(text.length>60000)throw Error('正文和表格合计超过6万字，请拆分资料后再分析。');
  const result=await companyAnalyze({mode:'extract',sources:[{title:doc.title,kind,text}]},{signal:controller.signal});
  if(run!==FS.aiRun||project!==PROJ.activeId||FS.doc!==doc)return;
  if(baseline!==$$('[data-fs-note]').map(el=>el.value).join('\n'))throw Error('你在分析期间修改了摘录，AI结果未覆盖，请重新分析。');
  if(!result.notes||typeof result.notes!=='object')throw Error('AI返回格式不正确，请重试。');
  for(const el of $$('[data-fs-note]'))el.value=typeof result.notes[el.dataset.fsNote]==='string'?result.notes[el.dataset.fsNote].slice(0,6000):'';
  FS.analysis=fsCleanAnalysis({method:'ai',at:new Date().toISOString(),missing:result.missing,conflicts:result.conflicts});fsAnalysisInfo();
  fsStatus('AI分析完成。核对周边、数据和投入后，点击“保存这份项目资料”。');
 }catch(e){if(run===FS.aiRun)fsStatus(e.name==='AbortError'?'已取消分析，原摘录未改动。':e.message)}
 finally{if(run===FS.aiRun){FS.aiController=null;$('#fsAnalyze').disabled=false;$('#fsAnalyzeCancel').hidden=true}}
};
$('#fsAnalyzeCancel').onclick=()=>FS.aiController?.abort();
