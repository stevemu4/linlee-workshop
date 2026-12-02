import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { TEMPLATES, TEAM_ROLES } from './core/templates.js';
import { GRADES, LINK_KEYS, PROJECT_STATUS, canEditProject } from './core/actions.js';
import { budgetSummary, daysBetween, formatMoney, formatPct } from './core/metrics.js';
import { fromCalculator } from './core/bridge.js';
import { api } from './store';
import {useProjectSpace,type Space} from '../ProjectSpace';
import { Modal, toast } from './ui';
import type { BudgetLine, Data, Person } from './types';
import type { CalcProject } from './toolStatus';

// ---------- 新项目：可以从测算台已有的项目带进来，沿用同一个 ID ----------
export function NewProject({ data, calcProjects, initialFrom, onClose, onCreated }: {
  data: Data; calcProjects: CalcProject[]; initialFrom?: string; onClose: () => void; onCreated: (id: string,space:Space) => void;
}) {
  const {space,member}=useProjectSpace();
  const [destination,setDestination]=useState<Space>(initialFrom?space:'device');
  const byRole = (r: string) => data.people.filter((u) => u.role === r);
  const fresh = useMemo(() => calcProjects.filter((c) => !data.projects.some((p) => p.id === c.id)), [calcProjects, data.projects]);
  // 从「测算台有 N 个项目可带入」点进来时，直接带好第一个，用户只需确认
  const seed = initialFrom ? fresh.find((x) => x.id === initialFrom) : undefined;
  const [from, setFrom] = useState(seed ? seed.id : '');
  const [form, setForm] = useState<Record<string, string>>(() => ({
    name: '', template: 'launch', launchDate: '', launchDateSource: 'prefill', grade: 'A', budgetWan: '',
    ...Object.fromEntries(TEAM_ROLES.map((r: string) => [`team_${r}`, ''])),
    ...(seed ? { name: seed.name, launchDate: seed.launch, ...fromCalculator(seed) } : {}),
  }));
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const useCalc = (id: string) => {
    setFrom(id);
    if(id)setDestination(space);
    const c = fresh.find((x) => x.id === id);
    if (!c) { setForm((f) => ({ ...f, name: '', launchDate: '', launchDateSource: 'prefill' })); return; }
    const m = fromCalculator(c);
    setForm((f) => ({ ...f, name: c.name, launchDate: c.launch, launchDateSource: 'prefill', grade: m.grade, template: m.template }));
  };

  const missing = !form.name.trim() ? '项目名称' : destination==='team' && !form.team_策划 ? '项目负责人' : '';
  const submit = async () => {
    if (missing || busy) return;
    setBusy(true);
    try {
      const p = await api.createProject({ ...form, ...(from ? { id: from } : {}) },destination);
      toast(from ? '已带进项目管理，测算台里的数据原样保留' : '项目已创建');
      onCreated(p.id,destination);
    } catch (e) { toast((e as Error).message, true); setBusy(false); }
  };

  return (
    <Modal title="新项目" onClose={onClose} wide
      footer={<>{missing && <span className="cm-xs faint cm-foot-hint">还差{missing}</span>}<button className="cm-btn" onClick={onClose}>取消</button><button className="cm-btn primary" disabled={busy || !!missing} onClick={submit}>{busy ? '正在创建…' : from ? '带进来' : '创建'}</button></>}>
      <label className="cm-field full">保存位置<select className="cm-input" value={destination} disabled={!!from} onChange={e=>setDestination(e.target.value as Space)}><option value="device">仅保存在本机</option><option value="team" disabled={!member}>{member?'上传云端，与营销部共享':'营销部共享（需管理员绑定成员）'}</option></select></label>
      {fresh.length > 0 && <label className="cm-field full">从测算台带进来<select className="cm-input" value={from} onChange={(e) => useCalc(e.target.value)}>
        <option value="">不用，新建一个</option>{fresh.map((c) => <option key={c.id} value={c.id}>{c.name}{c.launch ? ` · ${c.launch}` : ''}</option>)}
      </select></label>}
      <label className="cm-field full">项目名称<input className="cm-input" value={form.name} onChange={(e) => set('name', e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submit(); }} placeholder="比如：黄皮 · 夏日回归" /></label>
      <div className="cm-field full">节点模板<div className="cm-tpl">
        {Object.entries(TEMPLATES).map(([k, t]) => <button key={k} type="button" className={form.template === k ? 'on' : ''} onClick={() => set('template', k)}><b>{(t as { label: string }).label}</b>{(t as { nodes: unknown[] }).nodes.length} 个节点</button>)}
      </div></div>
      <label className="cm-field">上线日期（可后补）<input className="cm-input" type="date" value={form.launchDate} onChange={(e) => setForm({ ...form, launchDate: e.target.value, launchDateSource: 'manual' })} /></label>
      <div className="cm-field">等级 / 总预算（万元）<div className="cm-row6"><select className="cm-input" style={{ width: 90 }} value={form.grade} onChange={(e) => set('grade', e.target.value)}>{['S+', 'S', 'A', 'B'].map((g) => <option key={g}>{g}</option>)}</select>
        <input className="cm-input" type="number" min={0} value={form.budgetWan} onChange={(e) => set('budgetWan', e.target.value)} placeholder="可空" style={{ flex: 1 }} /></div></div>
      <div className="cm-field full">项目组<div className="cm-team-pick">
        {TEAM_ROLES.map((r: string) => <label key={r}><span>{r}{r === '策划' ? ' · 负责人' : ''}</span><select className="cm-input" value={form[`team_${r}`]} onChange={(e) => set(`team_${r}`, e.target.value)}>
          <option value="">{r==='策划'?(destination==='device'?'本人负责':'请选择负责人'):'交给项目负责人'}</option>{byRole(r).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>)}
      </div></div>
    </Modal>
  );
}

// ---------- 回填协同 ----------
export function FillCollab({ data, collabId, onClose }: { data: Data; collabId: string; onClose: () => void }) {
  const c = data.collabs.find((x) => x.id === collabId);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!c) return null;
  const submit = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    try { await api.advanceCollab({ collabId, action: 'fill', result: text.trim() }); toast('已回填，等发起人确认'); onClose(); } catch (e) { toast((e as Error).message, true); setBusy(false); }
  };
  return (
    <Modal title="回填协同结果" desc={`${c.item} · ${c.contact}`} onClose={onClose}
      footer={<><button className="cm-btn" onClick={onClose}>取消</button><button className="cm-btn primary" disabled={busy || !text.trim()} onClick={submit}>{busy ? '正在提交…' : '提交'}</button></>}>
      <label className="cm-field full">结果<textarea className="cm-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="比如：打样完成，单价 9.8 元，11/25 前到仓" /></label>
    </Modal>
  );
}


// ---------- 编辑项目：名称、等级、状态、上线日、项目组、文档链接 ----------
export function EditProject({ data, me, projectId, onClose }: { data: Data; me: Person | null; projectId: string; onClose: () => void }) {
  const p = data.projects.find((x) => x.id === projectId);
  const init = useMemo(() => p ? ({
    name: p.name, grade: p.grade, status: p.status, launchDate: p.launchDate, chatName: p.chatName || '',
    ...Object.fromEntries(TEAM_ROLES.map((r: string) => [`team_${r}`, p.team?.[r] || ''])),
    ...Object.fromEntries(LINK_KEYS.map((k: string) => [`link_${k}`, p.links?.[k] || ''])),
  }) as Record<string, string> : {}, [p?.id]);
  const [form, setForm] = useState(init);
  const [confirmLaunch, setConfirmLaunch] = useState(false);
  const [shift, setShift] = useState(true);
  const [busy, setBusy] = useState(false);
  if (!p) return null;
  const can = !!me && canEditProject(data, me.id, p);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const changed = Object.keys(form).filter((k) => form[k] !== init[k]);
  const delta = p.launchDate && form.launchDate && form.launchDate !== p.launchDate ? daysBetween(p.launchDate, form.launchDate) : 0;
  const byRole = (r: string) => data.people.filter((u) => u.role === r || u.id === form[`team_${r}`]);
  const submit = async () => {
    if (busy || (!changed.length && !confirmLaunch) || !form.name.trim()) return;
    setBusy(true);
    try {
      await api.updateProject({ projectId: p.id, ...Object.fromEntries(changed.map((k) => [k, form[k]])), ...(delta ? { shiftNodes: shift } : {}), ...(confirmLaunch ? { confirmLaunch: true } : {}) });
      toast('项目已更新'); onClose();
    } catch (e) { toast((e as Error).message, true); setBusy(false); }
  };
  return (
    <Modal title="编辑项目" desc={p.code} onClose={onClose} wide
      footer={<><button className="cm-btn" onClick={onClose}>取消</button><button className="cm-btn primary" disabled={!can || busy || (!changed.length && !confirmLaunch) || !form.name.trim()} onClick={submit}>{busy ? '正在保存…' : '保存'}</button></>}>
      {!can && <p className="cm-lock full">只有项目组成员或管理层能改。</p>}
      <fieldset className="cm-fieldset full" disabled={!can}>
        <label className="cm-field full">项目名称<input className="cm-input" value={form.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="cm-field">上线日期（可后补）<input className="cm-input" type="date" value={form.launchDate} onChange={(e) => set('launchDate', e.target.value)} /></label>
        {p.launchDate && !p.launchDateConfirmed && form.launchDate === p.launchDate && <label className="cm-check-line full"><input type="checkbox" checked={confirmLaunch} onChange={e => setConfirmLaunch(e.target.checked)} />确认这个上线日期，计入上线安排</label>}
        <div className="cm-field">等级 / 状态<div className="cm-row6">
          <select className="cm-input" style={{ width: 90 }} value={form.grade} onChange={(e) => set('grade', e.target.value)}>{GRADES.map((g: string) => <option key={g}>{g}</option>)}</select>
          <select className="cm-input" style={{ flex: 1 }} value={form.status} onChange={(e) => set('status', e.target.value)}>{PROJECT_STATUS.map((x: string) => <option key={x}>{x}</option>)}</select>
        </div></div>
        {Boolean(delta) && <label className="cm-check-line full"><input type="checkbox" checked={shift} onChange={(e) => setShift(e.target.checked)} />没完成的节点一起{delta > 0 ? '推后' : '提前'} {Math.abs(delta)} 天</label>}
        <div className="cm-field full">项目组<div className="cm-team-pick">
          {TEAM_ROLES.map((r: string) => <label key={r}><span>{r}</span><select className="cm-input" value={form[`team_${r}`]} onChange={(e) => set(`team_${r}`, e.target.value)}>
            <option value="">{r === '策划' ? '—' : '项目负责人兼'}</option>{byRole(r).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>)}
        </div></div>
        <label className="cm-field full">飞书群<input className="cm-input" value={form.chatName} onChange={(e) => set('chatName', e.target.value)} placeholder="群名" /></label>
        <div className="cm-field full">文档<div className="cm-links-pick">
          {LINK_KEYS.map((k: string) => <label key={k}><span>{k}</span><input className="cm-input" type="url" value={form[`link_${k}`]} onChange={(e) => set(`link_${k}`, e.target.value)} placeholder="https://" /></label>)}
        </div></div>
      </fieldset>
    </Modal>
  );
}

// ---------- 预算明细：按行改，金额以万元录入 ----------
type Draft = { key: string; id?: string; category: string; item: string; budget: string; committed: string; paid: string; separateApproval: boolean; removed?: boolean };
const wan = (yuan: number) => (yuan ? String(Math.round(yuan / 100) / 100) : '');
const yuan = (w: string) => Math.round((Number(w) || 0) * 10000);
const CATEGORIES = ['投放', '自媒体', '设计制作', '周边', '门店物料', 'IP 授权', '活动', '其他', '未分配'];
export function EditBudget({ data, me, projectId, onClose }: { data: Data; me: Person | null; projectId: string; onClose: () => void }) {
  const p = data.projects.find((x) => x.id === projectId);
  const lines = data.budgetLines.filter((l) => l.projectId === projectId);
  const toDraft = (l: BudgetLine): Draft => ({ key: l.id, id: l.id, category: l.category, item: l.item, budget: wan(l.budget), committed: wan(l.committed), paid: wan(l.paid), separateApproval: !!l.separateApproval });
  const [rows, setRows] = useState<Draft[]>(() => lines.length ? lines.map(toDraft) : [{ key: 'n0', category: '未分配', item: '', budget: '', committed: '', paid: '', separateApproval: false }]);
  const [busy, setBusy] = useState(false);
  if (!p) return null;
  const can = !!me && canEditProject(data, me.id, p);
  const edit = (key: string, patch: Partial<Draft>) => setRows((rs) => rs.map((r) => r.key === key ? { ...r, ...patch } : r));
  const live = rows.filter((r) => !r.removed);
  const preview = budgetSummary(live.map((r) => ({ budget: yuan(r.budget), committed: yuan(r.committed), paid: yuan(r.paid), separateApproval: r.separateApproval })));
  const orig = new Map(lines.map((l) => [l.id, toDraft(l)]));
  const dirty = (r: Draft) => {
    if (!r.id) return !r.removed && (r.item.trim() || yuan(r.budget) || yuan(r.committed) || yuan(r.paid));
    if (r.removed) return true;
    const o = orig.get(r.id)!;
    return (['category', 'item', 'budget', 'committed', 'paid', 'separateApproval'] as const).some((k) => String(o[k]) !== String(r[k]));
  };
  const todo = rows.filter(dirty);
  const save = async () => {
    if (busy || !todo.length) return;
    setBusy(true);
    try {
      for (const r of todo) {
        if (r.removed) await api.saveBudgetLine({ projectId, lineId: r.id, remove: true });
        else await api.saveBudgetLine({ projectId, ...(r.id ? { lineId: r.id } : {}), category: r.category, item: r.item, budget: yuan(r.budget), committed: yuan(r.committed), paid: yuan(r.paid), separateApproval: r.separateApproval });
      }
      toast('预算已保存'); onClose();
    } catch (e) { toast((e as Error).message, true); setBusy(false); }
  };
  return (
    <Modal title={`预算 · ${p.name}`} onClose={onClose} wide
      footer={<><span className="cm-xs muted cm-foot-hint">合计 {formatMoney(preview.budget)} · 已用 {formatPct(preview.usage)}</span><button className="cm-btn" onClick={onClose}>取消</button><button className="cm-btn primary" disabled={!can || busy || !todo.length} onClick={save}>{busy ? '正在保存…' : '保存'}</button></>}>
      {!can && <p className="cm-lock full">只有项目组成员或管理层能改。</p>}
      <div className="cm-bedit full">
        <div className="cm-bedit-r head"><span>科目</span><span>事项</span><span>预算（万）</span><span>已承诺</span><span>已付</span><span title="另行审批，不计入使用率">另批</span><span /></div>
        {live.map((r) => (
          <div key={r.key} className="cm-bedit-r">
            <select className="cm-input" disabled={!can} value={r.category} onChange={(e) => edit(r.key, { category: e.target.value })}>{[...new Set([...CATEGORIES, r.category])].map((c) => <option key={c}>{c}</option>)}</select>
            <input className="cm-input" disabled={!can} value={r.item} onChange={(e) => edit(r.key, { item: e.target.value })} placeholder="比如：达人种草" />
            {(['budget', 'committed', 'paid'] as const).map((k) => <input key={k} className="cm-input num" disabled={!can} type="number" min={0} step={0.1} value={r[k]} onChange={(e) => edit(r.key, { [k]: e.target.value })} placeholder="0" />)}
            <input type="checkbox" disabled={!can} checked={r.separateApproval} onChange={(e) => edit(r.key, { separateApproval: e.target.checked })} aria-label="另行审批" />
            <button className="cm-icon" disabled={!can} onClick={() => r.id ? edit(r.key, { removed: true }) : setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label="删掉这行"><Trash2 size={14} /></button>
          </div>
        ))}
        {can && <button className="cm-txt-btn cm-bedit-add" onClick={() => setRows((rs) => [...rs, { key: `n${Date.now()}`, category: '投放', item: '', budget: '', committed: '', paid: '', separateApproval: false }])}><Plus size={13} />加一行</button>}
      </div>
    </Modal>
  );
}
