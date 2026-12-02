import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { NODE_STATUS } from './core/templates.js';
import { daysBetween, lateDoneDays } from './core/metrics.js';
import type { CNode, Data, NodeStatus } from './types';

const AVATAR = ['#029B35', '#3F8F6B', '#B07D12', '#2F6A8A', '#8A5A9E', '#5B6B60', '#C0582F'];

export function Avatar({ data, id, size = 24 }: { data: Data; id?: string | null; size?: number }) {
  const i = data.people.findIndex((u) => u.id === id);
  const p = data.people[i];
  return (
    <span className="cm-avatar" title={p ? `${p.name} · ${p.role}` : '未指定'}
      style={{ width: size, height: size, fontSize: size * 0.44, background: p ? AVATAR[i % AVATAR.length] : 'var(--line-strong)' }}>
      {p ? p.name.slice(0, 1).toUpperCase() : '?'}
    </span>
  );
}

export const Grade = ({ g }: { g: string }) => <span className={`cm-grade ${g.startsWith('S') ? 'is-s' : ''}`}>{g}</span>;
export const Dot = ({ status }: { status: NodeStatus }) => <span className={`cm-st cm-st-${status}`} title={NODE_STATUS[status].label} />;
export const Chip = ({ tone = '', children }: { tone?: string; children: ReactNode }) => <span className={`cm-chip ${tone}`}>{children}</span>;

const STATUS_TONE: Record<string, string> = { todo: '', doing: 'good', pending: 'warn', blocked: 'bad', done: 'solid' };
export const StatusChip = ({ status }: { status: NodeStatus }) => <Chip tone={STATUS_TONE[status]}>{NODE_STATUS[status].label}</Chip>;
const COLLAB_TONE: Record<string, string> = { 待处理: 'bad', 处理中: 'good', 待确认: 'warn', 已完成: 'line' };
export const CollabChip = ({ status }: { status: string }) => <Chip tone={COLLAB_TONE[status]}>{status}</Chip>;
const PROJECT_TONE: Record<string, string> = { 筹备中: '', 进行中: 'good', 复盘中: 'warn', 已归档: 'line' };
export const ProjectChip = ({ status }: { status: string }) => <Chip tone={PROJECT_TONE[status]}>{status}</Chip>;

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export function dateCN(iso?: string | null, withWeek = false) {
  if (!iso) return '—';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return `${d.getMonth() + 1}月${d.getDate()}日${withWeek ? ` ${WEEK[d.getDay()]}` : ''}`;
}

/** 节点到期的人话 */
export function relDue(node: CNode, today: string): { text: string; tone: string } {
  if (node.status === 'done') {
    const late = lateDoneDays(node);
    return late ? { text: `晚 ${late} 天完成`, tone: 'warn' } : { text: '按时完成', tone: 'faint' };
  }
  const diff = daysBetween(today, node.dueDate);
  if (node.backlog) return { text: '模板建议', tone: 'faint' };
  if (diff < 0) return { text: `逾期 ${-diff} 天`, tone: 'bad' };
  if (diff === 0) return { text: '今天到期', tone: 'warn' };
  if (diff === 1) return { text: '明天到期', tone: 'warn' };
  return { text: `${diff} 天后`, tone: diff <= 7 ? '' : 'faint' };
}

export function launchText(launchDate: string, today: string, status?: string) {
  if (!launchDate) return '待排期';
  if (status === '已归档') return '已归档';
  const dl = daysBetween(today, launchDate);
  return dl > 0 ? `${dl} 天后上线` : dl === 0 ? '今天上线' : `上线第 ${-dl + 1} 天`;
}

interface BudgetLike { budget: number; paid: number; committed: number; level: string }
export function Bar({ b }: { b: BudgetLike }) {
  const pct = (v: number) => `${Math.max(0, Math.min(1, v)) * 100}%`;
  const paid = b.budget ? b.paid / b.budget : 0;
  const used = b.budget ? (b.paid + b.committed) / b.budget : 0;
  return <div className={`cm-meter ${b.level === 'ok' ? '' : b.level}`}><i className="commit" style={{ width: pct(used) }} /><i className="paid" style={{ width: pct(paid) }} /></div>;
}

// ---------- 弹窗 ----------
export function Modal({ title, desc, onClose, children, footer, wide }: { title: string; desc?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="cm-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`cm-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <div className="cm-modal-h"><div><h3>{title}</h3>{desc && <p>{desc}</p>}</div><button className="cm-icon" onClick={onClose} aria-label="关闭"><X size={16} /></button></div>
        <div className="cm-modal-b">{children}</div>
        {footer && <div className="cm-modal-f">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- 提示：和全站共用一套（可带「撤销」） ----------
export { toast, Toasts } from '../motion';

/** 小下拉菜单：点外面关 */
export function useOutside<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open, close]);
  return ref;
}

export function useToggle(initial = false) {
  const [on, set] = useState(initial);
  return [on, () => set((v) => !v), set] as const;
}
