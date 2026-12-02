// ⌘K：搜项目、跳页面、新建项目
import { useEffect, useMemo, useRef, useState } from 'react';
import { TABS, href, go } from './route';
import type { Data } from './types';

export default function Palette({ data, onClose, onNew }: { data: Data; onClose: () => void; onNew: () => void }) {
  const [kw, setKw] = useState('');
  const [sel, setSel] = useState(0);
  const all = useMemo(() => [
    ...data.projects.map((p) => ({ g: '项目', label: p.name, hint: `${p.status} · ${p.code}`, run: () => go(href.project(p.id)) })),
    ...TABS.map(([k, l]) => ({ g: '页面', label: l, hint: '', run: () => go(href.tab(k)) })),
    { g: '操作', label: '新建项目', hint: '', run: onNew },
  ], [data.projects, onNew]);
  const list = kw ? all.filter((it) => `${it.label}${it.hint}${it.g}`.toLowerCase().includes(kw.toLowerCase())) : all;
  const pick = (i: number) => { const it = list[i]; if (!it) return; onClose(); it.run(); };
  const listRef = useRef<HTMLDivElement>(null);
  // 键盘上下选时，选中项始终在可见范围里
  useEffect(() => { listRef.current?.querySelector('button.on')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  let group = '';
  return (
    <div className="cm-scrim top" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cm-palette" role="dialog" aria-label="搜索">
        <input autoFocus aria-label="搜项目、页面或操作" placeholder="搜项目、页面或操作…" value={kw}
          onChange={(e) => { setKw(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) pick(sel);
          }} />
        <div className="cm-pal-list" ref={listRef}>
          {list.length ? list.map((it, i) => {
            const head = it.g !== group ? <div className="cm-pal-g">{(group = it.g)}</div> : null;
            return <div key={`${it.g}${it.label}${i}`}>{head}<button className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => pick(i)}>{it.label}<span>{it.hint}</span></button></div>;
          }) : <div className="cm-empty">没有匹配的</div>}
        </div>
        <div className="cm-pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd>选择</span><span><kbd>↵</kbd>打开</span><span><kbd>Esc</kbd>关闭</span></div>
      </div>
    </div>
  );
}
