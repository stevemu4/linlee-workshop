/* 方案资料经工作坊现有认证服务调用公司 DeepSeek；Key 不进入网页。 */

const DOC_MAX_SOURCE=60000,DOC_MAX_TOTAL=90000;
const DOCA={busy:false,controller:null,run:0,importRun:0};
const docBlank=()=>({sources:[],fills:{},phases:[],conflicts:[],missing:[],generatedAt:'',basis:''});
function docSanitize(v){
  const d=docBlank();if(!v||typeof v!=='object')return d;
  const str=(x,n)=>typeof x==='string'?x.slice(0,n):'';
  d.sources=Array.isArray(v.sources)?v.sources.filter(s=>s&&typeof s==='object'&&typeof s.text==='string').slice(0,12).map(s=>({id:str(s.id,60)||docId(),kind:DOC_KINDS[s.kind]?s.kind:'other',title:str(s.title,120)||'资料',url:str(s.url,600),text:s.text.slice(0,DOC_MAX_SOURCE),readAt:str(s.readAt,40)})):[];
  const ids=new Set(DOC_SLOTS.map(x=>x[0]));
  if(v.fills&&typeof v.fills==='object')for(const [k,x] of Object.entries(v.fills))if(ids.has(k)&&typeof x==='string')d.fills[k]=x.slice(0,3000);
  d.phases=Array.isArray(v.phases)?v.phases.filter(p=>p&&typeof p==='object'&&normDate(p.from)&&normDate(p.to)&&normDate(p.to)>=normDate(p.from)).slice(0,8).map(p=>({name:str(p.name,20),from:normDate(p.from),to:normDate(p.to),content:str(p.content,600),budget:str(p.budget,20)})):[];
  d.conflicts=Array.isArray(v.conflicts)?v.conflicts.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,300)):[];
  d.missing=Array.isArray(v.missing)?v.missing.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,300)):[];
  d.phases.sort((a,b)=>a.from.localeCompare(b.from));
  if(d.phases.some((p,i)=>i>0&&p.from<=d.phases[i-1].to)){d.phases=[];d.conflicts.push('传播阶段日期重叠，未生成阶段目标；请核对资料后重新补写。')}
  d.generatedAt=str(v.generatedAt,40);d.basis=str(v.basis,30);
  return d;
}
const docId=()=>globalThis.crypto?.randomUUID?.()||'s-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const docGuessKind=title=>/复盘|总结|回顾/.test(title)?'last':/方案|计划|规划|提案|brief/i.test(title)?'next':'other';

/* ---------- 给 DeepSeek 的输入 ---------- */
function docContext(R){
  const P=docProducts(R),N=R.N,launch=normDate(S.launch),tot=n=>P.reduce((s,p)=>s+p.at(n),0);
  const ends=matBatchEnds(mpSanitizePlan(M.plan).cuts,N).ends;
  return {项目:S.name,级别:S.level,类型:S.tag,上线日:launch?`${launch}（${weekOf(launch)}）`:'待定',测算天数:N,参与门店:R.nowStores,
    产品:P.map(p=>({名称:p.name,[`${N}天杯数`]:Math.round(p.at(N)),杯均价:+fmt2(p.price),参考单品:p.it?p.it.parts.map(x=>`${x.p.name}·${x.s.name}（${x.s.launch||x.p.launch}上新）`).join('＋'):undefined})),
    [`${N}天合计杯数`]:tot(N),[`${N}天合计GMV元`]:Math.round(R.target),
    节点累计杯数:Object.fromEntries([...new Set([...NOPTS.filter(n=>n<N),N])].map(n=>[`D${n}${launch?'（'+md(addDays(launch,n-1))+'）':''}`,tot(n)])),
    分批:ends.map((b,i)=>{const a=i?ends[i-1]+1:1;return `第${i+1}批 D${a}至D${b}：${tot(b)-tot(a-1)}杯`})};
}
function docBasis(R){
  const text=JSON.stringify({context:docContext(R),sources:S.doc?.sources||[]});let h=2166136261;
  for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
  return (h>>>0).toString(16);
}
function docRequestBody(R,sources){return {mode:'document',context:docContext(R),sources:sources.map(({title,kind,text})=>({title,kind,text}))}}
function docParseReply(content){
  if(typeof content!=='string'||content.length>200000)throw Error('AI 返回的内容格式不对，再试一次。');
  let v;try{v=JSON.parse(content.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}catch{throw Error('AI 返回的不是完整 JSON，再试一次；资料太长的话删掉一两份。')}
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('AI 返回的内容格式不对。');
  return docSanitize({fills:v.fills,phases:v.phases,conflicts:v.conflicts,missing:v.missing});
}

/* ---------- 读资料 ---------- */
function docStatus(t){$('#docStatus').textContent=t||''}
function docAddSource(src){
  if(!projActive())throw Error('先新建或打开一个项目。');
  const d=S.doc||(S.doc=docBlank());const old=src.url?d.sources.findIndex(x=>x.url===src.url):-1;
  if(old<0&&d.sources.length>=12)throw Error('最多保留 12 份资料，请先移除不需要的资料。');
  const total=d.sources.reduce((s,x,i)=>s+(i===old?0:x.text.length),0);
  let text=String(src.text||'').replace(/\r/g,'').replace(/\n{3,}/g,'\n\n').trim();
  if(!text)throw Error(`${src.title||'这份资料'}是空的。`);
  if(text.length>DOC_MAX_SOURCE)throw Error(`资料超过 ${DOC_MAX_SOURCE/1e4} 万字，请拆分后再加入；本次未截断保存。`);
  if(total+text.length>DOC_MAX_TOTAL)throw Error(`资料合计超过 ${DOC_MAX_TOTAL/1e4} 万字，先删掉一份。`);
  const item={id:docId(),kind:src.kind||docGuessKind(src.title||''),title:String(src.title||'资料').slice(0,120),url:src.url||'',text,readAt:new Date().toISOString()};
  if(old>=0)d.sources[old]={...item,id:d.sources[old].id,kind:d.sources[old].kind};else d.sources.push(item);
}
function docReadLinks(urls){
  if(urls.length!==1){docStatus('每次读取一份飞书文档；核对并加入后再读下一份。');return}
  let url;try{url=fsDocumentUrl(urls[0])}catch(e){docStatus(e.message);return}
  fsShow();$('#fsUrl').value=url;$('#fsRead').click();
}
function docResetTransient(){
  DOCA.run++;DOCA.importRun++;DOCA.controller?.abort();DOCA.controller=null;DOCA.busy=false;
  for(const id of ['docPaste','docPasteTitle','docLinks'])if($('#'+id))$('#'+id).value='';
  docStatus('');
}
async function docReadFiles(files){
  const project=PROJ.activeId,run=++DOCA.importRun;
  for(const f of files){
    try{
      if(f.size>3*1024*1024)throw Error('文件超过 3MB');
      if(!/\.(md|markdown|txt|html?)$/i.test(f.name))throw Error('只收 .md / .txt / .html（飞书「导出 → Markdown」）');
      let text=await f.text();if(PROJ.activeId!==project||run!==DOCA.importRun)return;
      if(/\.html?$/i.test(f.name)){const doc=new DOMParser().parseFromString(text,'text/html');text=doc.body?.innerText||doc.body?.textContent||''}
      // 飞书导出的 Markdown 里图片是很长的临时链接，对 AI 没用
      text=text.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\\([*_#&|()[\]\-.+!])/g,'$1');
      docAddSource({title:f.name.replace(/\.[^.]+$/,'').replace(/^[0-9a-f]{8}-\d+_/,''),text});
    }catch(e){toast(`${f.name}：${e.message}`)}
  }
  if(PROJ.activeId===project&&run===DOCA.importRun){renderDocAgent();projSchedule()}
}

/* ---------- 生成 ---------- */
async function docGenerate(){
  if(DOCA.busy)return;
  const R=compute();
  if(R.error||!R.rows.length||R.target==null){docStatus('目标还没算出来，先在上面把目标算好。');return}
  const d=S.doc;if(!d.sources.length){docStatus('先加资料：去年复盘、明年方案，最好都有。');return}
  if(d.sources.reduce((n,s)=>n+s.text.length,0)>DOC_MAX_TOTAL){docStatus('资料合计超过 9 万字，请移除不相关的资料后再生成。');return}
  const baseline=JSON.stringify({context:docContext(R),doc:S.doc});
  const project=PROJ.activeId,run=++DOCA.run,controller=new AbortController();DOCA.controller=controller;
  const timer=setTimeout(()=>controller.abort(),600000);
  DOCA.busy=true;renderDocAgent();docStatus('已打开公司 AI 分析窗口；首次使用请登录工作坊。分析完成后会自动返回。');
  try{
    const body=docRequestBody(R,d.sources);
    const reply=await companyAnalyze(body,{signal:controller.signal});
    const out=docParseReply(JSON.stringify(reply));
    if(run!==DOCA.run)return;
    if(PROJ.activeId!==project)throw Error('生成期间切换了项目，结果没写入。');
    if(baseline!==JSON.stringify({context:docContext(compute()),doc:S.doc}))throw Error('生成期间资料或测算参数有变化，旧结果未写入，请重新补写。');
    Object.assign(S.doc,{fills:out.fills,phases:out.phases,conflicts:out.conflicts,missing:out.missing,basis:docBasis(R),generatedAt:new Date().toISOString()});
    projSchedule();docStatus(`补写了 ${Object.values(out.fills).filter(x=>x.trim()).length} 个空位${out.phases.length?`、${out.phases.length} 个传播阶段`:''}。下面是预览，核对后下载或复制。`);
  }catch(e){if(run===DOCA.run)docStatus(e.name==='AbortError'?'已取消或超时，原来的内容没动。':(e instanceof TypeError?'连不上公司 AI 服务，请检查网络。':e.message))}
  finally{clearTimeout(timer);if(run===DOCA.run){DOCA.busy=false;DOCA.controller=null;renderDocAgent()}}
}

/* ---------- 界面 ---------- */
function renderDocAgent(){
  if(!$('#docCard'))return;
  const d=S.doc||docBlank(),R=compute(),ok=!R.error&&R.rows.length&&R.target!=null;
  $('#docSources').innerHTML=d.sources.length?d.sources.map((s,i)=>`<li><select class="selcell" data-dkind="${i}" aria-label="${esc(s.title)} 类型">${Object.entries(DOC_KINDS).map(([k,l])=>`<option value="${k}" ${k===s.kind?'selected':''}>${l}</option>`).join('')}</select><b title="${esc(s.url||s.title)}">${esc(s.title)}</b><span class="sub">${s.text.length.toLocaleString()} 字${s.url?' · 飞书':''}</span><button class="btn sm ghost" type="button" data-ddel="${i}">移除</button></li>`).join(''):'<li class="sub">还没有资料。去年复盘 + 明年方案最好都放进来。</li>';
  $('#docGen').disabled=DOCA.busy||!d.sources.length||!ok;$('#docGen').textContent=DOCA.busy?'生成中…':Object.keys(d.fills).length?'重新补写':'AI 补写空位';
  $('#docCancel').hidden=!DOCA.busy;
  const notes=[...(d.basis&&ok&&d.basis!==docBasis(R)?[['需核对','测算参数或资料已变化，数字表已重算；AI 文字仍是上次结果，请重新补写或核对。']]:[]),...d.missing.map(x=>['还缺',x]),...d.conflicts.map(x=>['不一致',x])];
  $('#docNotes').innerHTML=notes.length?`<ul>${notes.map(([k,x])=>`<li><em>${k}</em>${esc(x)}</li>`).join('')}</ul>`:'';
  $('#docClear').hidden=!Object.keys(d.fills).length&&!d.phases.length;
  if(ok&&$('#docCard').open)$('#docPreview').textContent=docMarkdown(R,d);
  else if(!ok)$('#docPreview').textContent='目标算出来以后这里出预览。';
}
$('#docCard').addEventListener('toggle',()=>{if($('#docCard').open)renderDocAgent()});
$('#docReadLinks').onclick=()=>{const urls=[...new Set($('#docLinks').value.trim().split(/\s+/).filter(Boolean))];docReadLinks(urls)};
$('#docUseSaved').onclick=()=>fsShow();
$('#docFile').onchange=e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)docReadFiles(fs)};
$('#docPasteAdd').onclick=()=>{const text=$('#docPaste').value.trim(),title=$('#docPasteTitle').value.trim()||'粘贴的资料';if(!text){docStatus('先把正文粘贴进来。');return}try{docAddSource({title,text});$('#docPaste').value='';$('#docPasteTitle').value='';renderDocAgent();projSchedule();docStatus(`加上了「${title}」。`)}catch(e){docStatus(e.message)}};
$('#docSources').addEventListener('change',e=>{const i=e.target.dataset.dkind;if(i==null)return;S.doc.sources[+i].kind=e.target.value;projSchedule()});
$('#docSources').addEventListener('click',e=>{const b=e.target.closest('[data-ddel]');if(!b)return;S.doc.sources.splice(+b.dataset.ddel,1);renderDocAgent();projSchedule()});
$('#docGen').onclick=docGenerate;
$('#docCancel').onclick=()=>{DOCA.run++;DOCA.controller?.abort();DOCA.busy=false;renderDocAgent();docStatus('已取消。')};
$('#docClear').onclick=()=>{Object.assign(S.doc,{fills:{},phases:[],conflicts:[],missing:[],generatedAt:'',basis:''});renderDocAgent();projSchedule();docStatus('已清空 AI 补写的内容，资料还在。')};
$('#docDownload').onclick=()=>{const t=docOrToast();if(t)download(new Blob([t],{type:'text/markdown;charset=utf-8'}),filename((S.name||'测算')+'销售目标')+'.md')};
$('#docCopy').onclick=()=>{const t=docOrToast();if(t)copy(t,'目标文档')};
window.addEventListener('pagehide',()=>{docResetTransient()});
