/* 与品牌主题共用 token 的日期浮层。值始终使用 YYYY-MM-DD。 */
const parseCalendarDate=parseDate;
const localDate=todayCN;
function validCalendarInput(input){
  const valid=!input.value||!!parseCalendarDate(input.value);
  input.setCustomValidity(valid?'':'请填有效日期，例如 2026-12-10');
  return valid;
}
const Calendar=(()=>{
  const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16"/></svg>';
  const arrow=dir=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir<0?'m14 6-6 6 6 6':'m10 6 6 6-6 6'}"/></svg>`;
  const pop=document.createElement('div');pop.id='datePicker';pop.className='date-pop';pop.hidden=true;
  pop.setAttribute('role','dialog');pop.setAttribute('aria-label','选择日期');document.body.appendChild(pop);
  let active=null,year=0,month=0,focusDate='';
  const iso=d=>`${String(d.getUTCFullYear()).padStart(4,'0')}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
  const dateAt=(y,m,d)=>{const v=new Date(0);v.setUTCHours(0,0,0,0);v.setUTCFullYear(y,m,d);return v};
  function place(){
    if(!active||pop.hidden)return;
    const box=active.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight;
    const width=pop.offsetWidth,height=pop.offsetHeight;
    const below=vh-box.bottom-8,above=box.top-8;
    const top=below>=height||below>=above?box.bottom+8:box.top-height-8;
    pop.style.left=Math.max(12,Math.min(box.left,vw-width-12))+'px';
    pop.style.top=Math.max(12,Math.min(top,vh-height-12))+'px';
  }
  function close(focus=false){
    if(!active)return;const input=active;active=null;pop.hidden=true;input.setAttribute('aria-expanded','false');
    document.querySelector(`[data-date-for="${input.id}"]`)?.setAttribute('aria-expanded','false');
    if(focus)input.focus();
  }
  function render(focus=false){
    const selected=parseCalendarDate(active.value),today=localDate();
    const first=dateAt(year,month,1),start=dateAt(year,month,1-((first.getUTCDay()+6)%7));
    const years=Array.from({length:201},(_,i)=>1900+i);if(!years.includes(year))years.push(year);years.sort((a,b)=>a-b);
    const days=Array.from({length:42},(_,i)=>{const day=dateAt(start.getUTCFullYear(),start.getUTCMonth(),start.getUTCDate()+i),value=iso(day),outside=day.getUTCMonth()!==month;
      return `<button type="button" class="date-day${outside?' outside':''}${value===today?' today':''}" data-day="${value}" aria-label="${day.getUTCFullYear()}年${day.getUTCMonth()+1}月${day.getUTCDate()}日" aria-selected="${selected?value===iso(selected):false}" ${value===today?'aria-current="date"':''} tabindex="${value===focusDate?'0':'-1'}" ${day.getUTCFullYear()<1||day.getUTCFullYear()>9999?'disabled':''}>${day.getUTCDate()}</button>`;
    }).join('');
    pop.innerHTML=`<div class="date-head"><div class="date-selects"><select id="calendarYear" aria-label="选择年份">${years.map(y=>`<option value="${y}" ${y===year?'selected':''}>${y}年</option>`).join('')}</select><select id="calendarMonth" aria-label="选择月份">${Array.from({length:12},(_,m)=>`<option value="${m}" ${m===month?'selected':''}>${m+1}月</option>`).join('')}</select></div><div class="date-arrows"><button type="button" class="date-nav" data-month="-1" aria-label="上个月" ${year===1&&month===0?'disabled':''}>${arrow(-1)}</button><button type="button" class="date-nav" data-month="1" aria-label="下个月" ${year===9999&&month===11?'disabled':''}>${arrow(1)}</button></div></div><div class="date-week" aria-hidden="true">${['一','二','三','四','五','六','日'].map(d=>`<span>${d}</span>`).join('')}</div><div class="date-days" role="group" aria-label="${year}年${month+1}月">${days}</div><div class="date-foot"><button type="button" class="btn sm" data-action="clear">清除</button><button type="button" class="btn sm date-today" data-action="today">今天</button><button type="button" class="btn sm" data-action="close" aria-label="关闭日历">关闭</button></div><p class="date-caption">绿色描边为今天 · 可直接输入年-月-日</p>`;
    if(focus)pop.querySelector(`[data-day="${focusDate}"]`)?.focus({preventScroll:true});place();
  }
  function open(input,focus=false){
    if(active&&active!==input)close();active=input;
    const host=input.closest('dialog')||document.body;if(pop.parentNode!==host)host.appendChild(pop);
    const chosen=parseCalendarDate(input.value)||parseCalendarDate(localDate());
    year=chosen.getUTCFullYear();month=chosen.getUTCMonth();focusDate=iso(chosen);
    pop.setAttribute('aria-label',(input.closest('label')?.querySelector('.lbl')?.textContent||'')+'：选择日期');
    pop.hidden=false;input.setAttribute('aria-expanded','true');document.querySelector(`[data-date-for="${input.id}"]`)?.setAttribute('aria-expanded','true');render(focus);
  }
  function choose(value){
    const input=active;input.value=value;validCalendarInput(input);
    input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));close(true);
  }
  function changeMonth(delta){
    const next=dateAt(year,month+delta,1);if(next.getUTCFullYear()<1||next.getUTCFullYear()>9999)return;
    year=next.getUTCFullYear();month=next.getUTCMonth();focusDate=iso(next);render();
  }
  function bind(input){
    if(input.dataset.calBound)return;input.dataset.calBound='1';
    input.setAttribute('aria-controls',pop.id);input.setAttribute('aria-haspopup','dialog');input.setAttribute('aria-expanded','false');
    input.addEventListener('click',()=>open(input));
    input.addEventListener('input',()=>validCalendarInput(input));
    input.addEventListener('change',()=>{const d=parseCalendarDate(input.value);if(d)input.value=iso(d);validCalendarInput(input)});
    input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();open(input,true)}else if(e.key==='Escape'&&active===input&&!pop.hidden){e.preventDefault();e.stopPropagation();close()}});
    const btn=document.querySelector(`[data-date-for="${input.id}"]`);btn.innerHTML=icon;btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls',pop.id);btn.setAttribute('aria-expanded','false');
    btn.addEventListener('click',e=>{e.preventDefault();active===input&&!pop.hidden?close(true):open(input,true)});
  }
  document.querySelectorAll('[data-calendar]').forEach(bind);
  pop.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.day)return choose(b.dataset.day);
    if(b.dataset.month){const delta=b.dataset.month;changeMonth(+delta);pop.querySelector(`[data-month="${delta}"]`)?.focus({preventScroll:true});return}
    if(b.dataset.action==='today')choose(localDate());
    else if(b.dataset.action==='clear')choose('');
    else if(b.dataset.action==='close')close(true);
  });
  pop.addEventListener('change',e=>{
    const id=e.target.id;if(id==='calendarYear')year=+e.target.value;else if(id==='calendarMonth')month=+e.target.value;else return;
    focusDate=iso(dateAt(year,month,1));render();pop.querySelector('#'+id).focus({preventScroll:true});
  });
  pop.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return}
    const value=e.target.dataset.day;if(!value)return;
    const d=parseCalendarDate(value);let next;
    const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    if(e.key in offsets)next=dateAt(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+offsets[e.key]);
    else if(e.key==='Home')next=dateAt(year,month,d.getUTCDate()-((d.getUTCDay()+6)%7));
    else if(e.key==='End')next=dateAt(year,month,d.getUTCDate()+6-((d.getUTCDay()+6)%7));
    else if(e.key==='PageUp'||e.key==='PageDown'){const n=dateAt(year,month+(e.key==='PageUp'?-1:1),1);next=dateAt(n.getUTCFullYear(),n.getUTCMonth(),Math.min(d.getUTCDate(),dateAt(n.getUTCFullYear(),n.getUTCMonth()+1,0).getUTCDate()))}
    if(next){e.preventDefault();if(next.getUTCFullYear()<1||next.getUTCFullYear()>9999)return;year=next.getUTCFullYear();month=next.getUTCMonth();focusDate=iso(next);render(true)}
  });
  document.addEventListener('pointerdown',e=>{if(active&&!pop.contains(e.target)&&!active.closest('.date-field').contains(e.target))close()});
  document.addEventListener('focusin',e=>{if(active&&!pop.contains(e.target)&&!active.closest('.date-field').contains(e.target))close()});
  window.addEventListener('resize',place);
  document.addEventListener('scroll',e=>{if(active&&!pop.contains(e.target))place()},true);
  document.querySelector('.tabs').addEventListener('click',()=>close());
  return {bind,close};
})();
