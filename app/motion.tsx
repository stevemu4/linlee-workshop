// 动效的 JS 部分：只做 CSS 做不到的事——记住"从哪来"（位置、上一个值、刚被删掉的元素）。
// 动画本身只动 transform 和 opacity，交给合成线程；时长、曲线和 motion.css 是同一套。
import {useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject} from 'react';
import {createPortal} from 'react-dom';

export const EASE_OUT = 'cubic-bezier(.22,1,.36,1)';
export const EASE_IN = 'cubic-bezier(.4,0,1,1)';
export const DUR = {press: 90, fast: 150, base: 220, slow: 340, spring: 460};

const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reducedMotion = () => !!motionQuery?.matches;

// ---------- Presence：关掉时先播完退场，再真正卸载 ----------
/** 子树在 show 变 false 后继续保留 exit 毫秒，外层打上 data-presence="out"，CSS 据此播退场。 */
export function Presence({show, exit = DUR.fast, children}: {show: boolean; exit?: number; children: ReactNode}) {
  const [mounted, setMounted] = useState(show);
  const last = useRef<ReactNode>(children);
  if (show) last.current = children;
  useEffect(() => {
    if (show) { setMounted(true); return; }
    const t = setTimeout(() => setMounted(false), reducedMotion() ? 0 : exit);
    return () => clearTimeout(t);
  }, [show, exit]);
  if (!show && !mounted) return null;
  return <div data-presence={show ? 'in' : 'out'} style={{display: 'contents'}}>{show ? children : last.current}</div>;
}

// ---------- 数字：变大往上翻，变小往下翻 ----------
export function Num({value, children, className = ''}: {value: number | string; children?: ReactNode; className?: string}) {
  const prev = useRef(value);
  const a = Number(prev.current), b = Number(value);
  const dir = prev.current === value ? '' : Number.isFinite(a) && Number.isFinite(b) ? (b > a ? 'up' : 'down') : 'up';
  useEffect(() => { prev.current = value; }, [value]);
  return <span key={String(value)} className={`m-num ${className}`} data-dir={dir || undefined}>{children ?? value}</span>;
}

// ---------- 滑动选中指示器 ----------
/**
 * 在容器里放一个 <span className="m-ind"/>，它会滑到当前选中项下面。
 * 选中项用 active 选择器找；容器尺寸变化（窗口缩放、换行）时直接跟过去，不播动画。
 */
export function useIndicator<T extends HTMLElement>(ref: RefObject<T | null>, active: string, signal: unknown) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const place = (still: boolean) => {
      const el = box.querySelector<HTMLElement>(active);
      if (!el || !el.offsetWidth) { box.setAttribute('data-ind-hidden', ''); return; }
      if (still) box.setAttribute('data-ind-still', '');
      box.removeAttribute('data-ind-hidden');
      box.style.setProperty('--ind-x', el.offsetLeft + 'px');
      box.style.setProperty('--ind-y', el.offsetTop + 'px');
      box.style.setProperty('--ind-w', el.offsetWidth + 'px');
      box.style.setProperty('--ind-h', el.offsetHeight + 'px');
      if (still) requestAnimationFrame(() => requestAnimationFrame(() => box.removeAttribute('data-ind-still')));
    };
    const first = box.dataset.ind !== 'ready';
    place(first);
    if (first) box.dataset.ind = 'ready';
    const ro = new ResizeObserver(() => place(true));
    ro.observe(box);
    return () => ro.disconnect();
  }, [ref, active, signal]);
}

// ---------- FLIP 列表：增、删、换位置都交代清楚 ----------
type Snap = {x: number; y: number; w: number; h: number; el: HTMLElement};
/**
 * 容器里带 data-flip="唯一键" 的子元素：
 *  - 位置变了 → 从旧位置滑到新位置
 *  - 新出现   → 淡入
 *  - 被删掉   → 留个影子在原地淡出，其余元素同时补位
 * signal 变了才计算（传列表的键串），轮询刷新不会白算。容器需要 position:relative。
 */
export function useFlip<T extends HTMLElement>(ref: RefObject<T | null>, signal: string, {ghosts = true}: {ghosts?: boolean} = {}) {
  const snaps = useRef<Map<string, Snap>>(new Map());
  const measure = () => {
    const box = ref.current;
    const map = new Map<string, Snap>();
    if (!box) return map;
    const base = box.getBoundingClientRect();
    if (!base.width) return map;
    box.querySelectorAll<HTMLElement>('[data-flip]').forEach(el => {
      const r = el.getBoundingClientRect();
      map.set(el.dataset.flip!, {x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height, el});
    });
    return map;
  };
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const before = snaps.current;
    // 上一段位移还没播完又变了：从"现在看到的位置"接着走，而不是先跳回终点再出发
    const base = box.getBoundingClientRect();
    const live = new Map<string, {x: number; y: number}>();
    box.querySelectorAll<HTMLElement>('[data-flip]').forEach(el => {
      const running = el.getAnimations().filter(a => a.id === 'flip' && a.playState === 'running');
      if (!running.length) return;
      const r = el.getBoundingClientRect();
      live.set(el.dataset.flip!, {x: r.left - base.left, y: r.top - base.top});
      running.forEach(a => a.cancel());
    });
    const after = measure();
    snaps.current = after;
    if (!before.size || !after.size || reducedMotion()) return;
    let shared = 0;
    for (const k of after.keys()) if (before.has(k)) shared++;
    if (!shared) return; // 整页换了内容（换路由、换筛选到全新集合），交给页面过渡
    const changes = after.size + before.size - 2 * shared;
    if (changes > 40) return; // 一次变太多，逐个动只会乱
    for (const [k, now] of after) {
      const old = before.get(k);
      if (!old) {
        now.el.animate([{opacity: 0, transform: 'scale(.98)'}, {opacity: 1, transform: 'none'}], {duration: DUR.base, easing: EASE_OUT, delay: 60, fill: 'backwards'});
        continue;
      }
      const from = live.get(k) || old;
      const dx = from.x - now.x, dy = from.y - now.y;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) now.el.animate([{transform: `translate(${dx}px,${dy}px)`}, {transform: 'none'}], {duration: DUR.slow, easing: EASE_OUT, id: 'flip'});
    }
    for (const [k, old] of before) {
      if (!ghosts || after.has(k) || old.el.isConnected) continue;
      const ghost = old.el;
      Object.assign(ghost.style, {position: 'absolute', left: old.x + 'px', top: old.y + 'px', width: old.w + 'px', height: old.h + 'px', margin: '0', pointerEvents: 'none', zIndex: '0', boxSizing: 'border-box'});
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.removeAttribute('data-flip');
      box.appendChild(ghost);
      ghost.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'scale(.97)'}], {duration: DUR.fast, easing: EASE_IN, fill: 'forwards'}).finished.then(() => ghost.remove(), () => ghost.remove());
    }
  }, [signal]); // eslint-disable-line react-hooks/exhaustive-deps
  // 容器尺寸变了（窗口缩放、展开收起）就重新记位置，避免下次把这次的跳变也播一遍
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { snaps.current = measure(); }); });
    ro.observe(box);
    return () => { ro.disconnect(); cancelAnimationFrame(frame); };
  }, [ref]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- 统一提示条（带撤销） ----------
type ToastAction = {label: string; run: () => void};
type ToastState = {id: number; msg: string; err: boolean; action?: ToastAction; leaving?: boolean} | null;
let toastState: ToastState = null;
const toastSubs = new Set<() => void>();
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const emit = () => toastSubs.forEach(f => f());
function leave(id: number) {
  if (toastState?.id !== id) return;
  toastState = {...toastState, leaving: true}; emit();
  toastTimer = setTimeout(() => { if (toastState?.id === id) { toastState = null; emit(); } }, reducedMotion() ? 0 : DUR.fast);
}
/** 一句话的结果反馈。带 action 时停留更久，方便点撤销。 */
export function toast(msg: string, opts: boolean | {err?: boolean; action?: ToastAction} = false) {
  const o = typeof opts === 'boolean' ? {err: opts} : opts;
  const id = Date.now() + Math.random();
  toastState = {id, msg, err: !!o.err, action: o.action};
  emit();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => leave(id), o.action ? 5200 : o.err ? 4200 : 2600);
}
export function Toasts() {
  const t = useSyncExternalStore(f => { toastSubs.add(f); return () => { toastSubs.delete(f); }; }, () => toastState);
  if (!t) return null;
  return createPortal(<div className={`m-toast ${t.err ? 'err' : ''}`} role={t.err ? 'alert' : 'status'} key={t.id} data-leaving={t.leaving || undefined}
    onPointerEnter={() => clearTimeout(toastTimer)} onPointerLeave={() => { clearTimeout(toastTimer); toastTimer = setTimeout(() => leave(t.id), 1600); }}>
    <i /><span>{t.msg}</span>
    {t.action && <button onClick={() => { const run = t.action!.run; leave(t.id); run(); }}>{t.action.label}</button>}
  </div>, document.body);
}

// ---------- 统一确认框（替代 window.confirm：不阻塞页面、样式和弹窗一致） ----------
type Ask = {title: string; body?: string; ok?: string; cancel?: string; danger?: boolean; resolve: (v: boolean) => void} | null;
let askState: Ask = null;
const askSubs = new Set<() => void>();
export function confirmAsk(o: {title: string; body?: string; ok?: string; cancel?: string; danger?: boolean}): Promise<boolean> {
  askState?.resolve(false);
  return new Promise(resolve => { askState = {...o, resolve}; askSubs.forEach(f => f()); });
}
function settle(v: boolean) { const a = askState; askState = null; askSubs.forEach(f => f()); a?.resolve(v); }
export function ConfirmHost() {
  const a = useSyncExternalStore(f => { askSubs.add(f); return () => { askSubs.delete(f); }; }, () => askState);
  return createPortal(<Presence show={!!a}>{a && <ConfirmDialog ask={a}/>}</Presence>, document.body);
}

function ConfirmDialog({ask}: {ask: NonNullable<Ask>}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    (ask.danger ? cancel : ok).current?.focus();
    return () => node.close();
  }, [ask]);
  const choose = (value:boolean) => { if (askState === ask) settle(value); };
  return <dialog ref={dialog} className="confirm-sheet" role="alertdialog" aria-labelledby="confirmation-title"
    aria-describedby={ask.body ? 'confirmation-detail' : undefined}
    onCancel={e=>{e.preventDefault();choose(false);}} onClick={e=>{
      if(e.target!==dialog.current)return;
      const r=e.currentTarget.getBoundingClientRect();
      if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)choose(false);
    }}>
    <h3 id="confirmation-title">{ask.title}</h3>{ask.body && <p id="confirmation-detail">{ask.body}</p>}
    <div><button ref={cancel} onClick={()=>choose(false)}>{ask.cancel || '取消'}</button>
      <button ref={ok} className={ask.danger?'danger':'primary'} onClick={()=>choose(true)}>{ask.ok || '确定'}</button></div>
  </dialog>;
}

/** 延迟展示：操作很快完成时，加载提示根本不出现。 */
export function useLate(on: boolean, ms = 300) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) { setLate(false); return; }
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return on && late;
}
