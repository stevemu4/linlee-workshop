// 节点详情：右侧滑出。改状态、备注、审稿轮次；有对应工具的节点直接去工具。
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, ArrowUp, ArrowDown, ArrowUpRight, Lock, Check } from 'lucide-react';
import { NODE_STATUS } from './core/templates.js';
import { canEditNode } from './core/actions.js';
import { NODE_TOOL, TOOL_LABEL, toolProject } from './core/bridge.js';
import { api, peek, q } from './store';
import { Avatar, CollabChip, Dot, StatusChip, Chip, dateCN, relDue, toast } from './ui';
import type { CNode, Data, NodeStatus, OpenTool, Person, ToolId } from './types';

const TYPE_HINT: Record<string, string> = {
  '主 KV 设计': 'KV', 门店物料画面: '门店物料', 自媒体内容制作: '文案', '达人 brief 与脚本': '文案', 周边打样: '周边',
  首日战报: '战报', 创意提案过会: '方案', 投放规划与预算: '方案', 达人筛选与报价: '方案',
};

/** 改状态并给"撤销"：撤销就是把状态（和卡点原因）改回去。 */
export async function changeStatus(n: CNode, status: NodeStatus, extra: Record<string, unknown> = {}, label?: string) {
  const before = { status: n.status, blockedReason: n.blockedReason };
  try {
    await api.setNodeStatus({ nodeId: n.id, status, ...extra });
    toast(label || `「${n.name}」改为${NODE_STATUS[status].label}`, {
      action: {
        label: '撤销', run: () => {
          api.setNodeStatus({ nodeId: n.id, status: before.status, ...(before.status === 'blocked' ? { blockedReason: before.blockedReason } : {}) })
            .then(() => toast('已撤销'), (e) => toast((e as Error).message, true));
        },
      },
    });
  } catch (e) { toast((e as Error).message, true); }
}

type NoteState = '' | 'saving' | 'saved' | 'error';
type NoteDraft = {id:string; name:string; text:string; saved:string; state:NoteState; pending:number; queued?:string};

export default function Inspector({ data, today, me, nodeId, onSelect, onClose, openTool }: {
  data: Data; today: string; me: Person | null; nodeId: string | null; onSelect: (id: string) => void; onClose: () => void;
  openTool: OpenTool;
}) {
  const current = nodeId ? data.nodes.find((x) => x.id === nodeId) : undefined;
  // 关的时候先留着上一个节点的内容，让面板带着内容滑出去，而不是先变空再走
  const last = useRef<CNode | undefined>(undefined);
  if (current) last.current = current;
  const n = current || last.current;
  const open = !!current;

  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [askReason, setAskReason] = useState(false);
  const [noteState, setNoteState] = useState<NoteState>('');
  const [pending, setPending] = useState<NodeStatus | ''>('');
  const reasonRef = useRef<HTMLInputElement>(null);
  const drafts = useRef(new Map<string,NoteDraft>());
  const draft = useRef<NoteDraft | null>(null);
  const writes = useRef(Promise.resolve());

  function showState(d:NoteDraft, state:NoteState) {
    d.state = state;
    if (draft.current === d) setNoteState(state);
  }

  // 所有请求按离开输入框的顺序提交，共享看板每次写入都会递增版本。
  function saveNote(d = draft.current) {
    if (!d || d.text.trim() === d.saved.trim() && !d.pending) return;
    const text = d.text.trim();
    if (d.pending && d.queued === text) return;
    const account = peek().account?.id;
    d.queued = text;
    d.pending++;
    showState(d,'saving');
    writes.current = writes.current.then(async () => {
      try {
        if (text !== d.saved) {
          if (!account || peek().account?.id !== account) throw Error('账号已切换。');
          await api.setNodeStatus({ nodeId:d.id, note:text });
          d.saved = text;
        }
        if (d.pending === 1) showState(d,d.text.trim() === text ? 'saved' : '');
      } catch (error) {
        showState(d,'error');
        toast(`「${d.name}」备注未保存。${(error as Error).message}`,true);
      } finally {
        d.pending--;
        if (!d.pending && d !== draft.current && d.state !== 'error' && d.text.trim() === d.saved) drafts.current.delete(d.id);
      }
    });
  }

  useLayoutEffect(() => {
    const previous = draft.current;
    if (!open || previous?.id !== n?.id) {
      draft.current = null;
      if (previous && previous.state !== 'error') saveNote(previous);
    }
    if (!open || !n) return;
    const remote = n.note || '';
    let d = drafts.current.get(n.id);
    if (!d || (!d.pending && d.text.trim() === d.saved && d.saved !== remote)) {
      d = {id:n.id,name:n.name,text:remote,saved:remote,state:'',pending:0};
      drafts.current.set(n.id,d);
    }
    draft.current = d;
    setNote(d.text);
    setNoteState(d.state);
  }, [open,n?.id,n?.note]);

  useEffect(() => {
    if (!n) return;
    setReason(n.blockedReason || '');
    setAskReason(n.status === 'blocked');
  }, [n?.id,n?.blockedReason,n?.status]);

  // 方向：用上下键切换节点时，内容从对应方向进来
  const prevIdx = useRef(-1);
  if (!n) return <aside className="cm-ins" aria-hidden="true" inert />;
  const Q = q(data);
  const p = Q.project(n.projectId);
  if (!p) return <aside className="cm-ins" aria-hidden="true" inert />;
  const nodes = Q.nodesOf(p.id);
  const idx = nodes.indexOf(n);
  const dir = prevIdx.current === -1 || prevIdx.current === idx ? '' : idx > prevIdx.current ? 'down' : 'up';
  prevIdx.current = open ? idx : -1;
  const r = relDue(n, today);
  const can = !!me && canEditNode(data, me.id, n);
  const collabs = Q.collabsOf(p.id).filter((c) => c.nodeName === n.name);
  const hint = TYPE_HINT[n.name];
  const assets = hint ? Q.assetsOf(p.id).filter((a) => a.type === hint && a.status !== '作废') : [];
  const tool = NODE_TOOL[(n.templateName || n.name) as keyof typeof NODE_TOOL] as ToolId | undefined;

  const setStatus = (s: NodeStatus) => {
    if (s === n.status && s !== 'blocked') return;
    if (s === 'blocked') {
      // 标卡点要原因：没写就把输入框直接给出来并聚焦，写完回车或点「标记卡点」
      if (!reason.trim()) { setAskReason(true); requestAnimationFrame(() => reasonRef.current?.focus()); return; }
      setPending('blocked');
      void changeStatus(n, 'blocked', { blockedReason: reason.trim() }, `已标记卡点：${reason.trim()}`).finally(() => setPending(''));
      return;
    }
    // 先把选中态挪过去，网络回来前人就看到"按下去了"
    setPending(s);
    void changeStatus(n, s).finally(() => setPending(''));
  };
  const editNote = (v: string) => { setNote(v); setNoteState(''); if (draft.current?.id === n.id) { draft.current.text = v; draft.current.state = ''; } };

  return (
    <aside className={`cm-ins ${open ? 'open' : ''}`} aria-label="节点详情" aria-hidden={!open} inert={!open}>
      <div className="cm-ins-body" key={n.id} data-dir={dir || undefined}>
        <div className="cm-ins-h">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="cm-eyebrow">{p.name} · {n.stage}</div>
            <h2>{n.name}</h2>
            <div className="cm-row6"><StatusChip status={n.status} /><Chip tone={r.tone === 'bad' ? 'bad' : r.tone === 'warn' ? 'warn' : ''}>{r.text}</Chip></div>
          </div>
          <button className="cm-icon" onClick={onClose} title="关闭（Esc）" aria-label="关闭节点详情"><X size={16} /></button>
        </div>
        <div className="cm-ins-b">
          {!can && <div className="cm-lock"><Lock size={14} /><span>{me ? '只读' : '绑定岗位后可编辑'}</span></div>}
          {tool && <button className="cm-btn primary full" onClick={() => openTool(tool, toolProject(p))}>在{TOOL_LABEL[tool]}打开这个项目<ArrowUpRight size={15} /></button>}
          <dl className="cm-kv">
            <dt>负责人</dt><dd>{can
              ? <select className="cm-input" value={n.ownerId} aria-label="负责人" onChange={(e) => api.updateNode({ nodeId: n.id, ownerId: e.target.value }).then(() => toast(`已交给 ${Q.name(e.target.value)}`), (err) => toast((err as Error).message, true))}>
                  {data.people.filter((u) => u.role !== '本机' || u.id === n.ownerId).map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}
                </select>
              : <><Avatar data={data} id={n.ownerId} />{Q.name(n.ownerId)}<span className="muted">· {n.role}</span></>}</dd>
            <dt>到期</dt><dd>{can
              ? <input className="cm-input" type="date" value={n.dueDate} aria-label="到期日" onChange={(e) => { const v = e.target.value; if (/^20\d\d-\d\d-\d\d$/.test(v) && v !== n.dueDate) api.updateNode({ nodeId: n.id, dueDate: v }).then(() => toast(`到期改为 ${dateCN(v)}`), (err) => toast((err as Error).message, true)); }} />
              : dateCN(n.dueDate, true)}</dd>
            {n.doneAt && <><dt>完成</dt><dd>{dateCN(n.doneAt)}</dd></>}
            {n.collabDept && <><dt>协同方</dt><dd>{n.collabDept}</dd></>}
            {n.reviewRound !== null && <><dt>审稿</dt><dd>第 {n.reviewRound} 轮<button className="cm-btn s" disabled={!can} onClick={() => api.setNodeStatus({ nodeId: n.id, addReviewRound: true }).then(() => toast('审稿轮次 +1'), (e) => toast((e as Error).message, true))}>+1 轮</button></dd></>}
          </dl>
          <div className="cm-sec-t">状态</div>
          <div className="cm-status-pick" role="radiogroup" aria-label="节点状态">
            {(Object.keys(NODE_STATUS) as NodeStatus[]).map((k) => (
              <button key={k} role="radio" aria-checked={(pending || n.status) === k} className={(pending || n.status) === k ? 'on' : ''} disabled={!can || (!!pending && pending !== k)} onClick={() => setStatus(k)}><Dot status={k} />{NODE_STATUS[k].label}</button>
            ))}
          </div>
          <div className={`cm-reveal ${askReason ? 'open' : ''}`}>
            <div inert={!askReason}>
              <label className="cm-field">卡在哪
                <div className="cm-row-input">
                  <input ref={reasonRef} className="cm-input" value={reason} disabled={!can} onChange={(e) => setReason(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && reason.trim()) setStatus('blocked'); }} placeholder="比如：等 IP 方回复" />
                  {can && (n.status !== 'blocked' || reason.trim() !== (n.blockedReason || '').trim()) &&
                    <button className="cm-btn s primary" disabled={!reason.trim()} onClick={() => setStatus('blocked')}>{n.status === 'blocked' ? '更新原因' : '标记卡点'}</button>}
                </div>
              </label>
            </div>
          </div>
          <label className="cm-field">备注
            <textarea className="cm-input" value={note} disabled={!can} onChange={(e) => editNote(e.target.value)} onBlur={() => void saveNote()} placeholder="进展、备注" />
          </label>
          <div className="cm-note-state" aria-live="polite">
            {noteState === 'saving' ? '正在保存…' : noteState === 'saved' ? <span className="good"><Check size={12} />已保存</span> : noteState === 'error' ? <button className="cm-txt-btn" disabled={!can} onClick={() => saveNote()}>保存失败，点这里重试</button> : null}
          </div>
          <div className="cm-sec-t">协同</div>
          {collabs.length ? collabs.map((c) => <div key={c.id} className="cm-cl"><div className="cm-cl-s"><CollabChip status={c.status} /><span>{c.contact}</span></div><div className="cm-cl-t">{c.item}</div>{c.result && <div className="cm-xs muted">{c.result}</div>}</div>) : <div className="faint cm-sm">—</div>}
          <div className="cm-sec-t">素材</div>
          {assets.length ? assets.map((a) => <a key={a.id} className="cm-as" href={a.url} target="_blank" rel="noopener noreferrer"><span className={`cm-glyph t-${a.type}`}>{a.type.slice(0, 2)}</span><span className="cm-as-t">{a.title} · {a.version} · {a.status}</span><ArrowUpRight size={13} /></a>) : <div className="faint cm-sm">—</div>}
        </div>
      </div>
      <div className="cm-ins-f">
        <button className="cm-btn s" disabled={idx <= 0} onClick={() => onSelect(nodes[idx - 1].id)} title="上一个节点（↑）"><ArrowUp size={14} />上一个</button>
        <button className="cm-btn s" disabled={idx >= nodes.length - 1} onClick={() => onSelect(nodes[idx + 1].id)} title="下一个节点（↓）"><ArrowDown size={14} />下一个</button>
        <span className="grow" /><span className="faint cm-xs">{idx + 1} / {nodes.length}</span>
      </div>
    </aside>
  );
}
