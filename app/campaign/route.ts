// 地址：#campaign 全览 · #campaign/<页> · #campaign/p/<项目ID>
// 兼容 Codex 版的旧地址 #campaign/cloud/... 和 #campaign/focus/...
import { useEffect, useState } from 'react';

export const TABS = [
  ['overview', '全览'],
  ['todo', '待办'],
  ['collab', '协同'],
  ['assets', '素材'],
  ['budget', '预算'],
  ['report', '周报'],
  ['archive', '档案'],
] as const;
export type Tab = (typeof TABS)[number][0];

export type Route =
  | { view: 'project'; id: string; params: Record<string, string> }
  | { view: Tab; params: Record<string, string> };

const isTab = (s: string): s is Tab => TABS.some(([k]) => k === s);

export function parse(hash: string): Route {
  const raw = hash.replace(/^#campaign\/?/, '');
  const [path, query = ''] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  const [a, b] = path.split('/').map((x) => decodeURIComponent(x || ''));
  if ((a === 'p' || a === 'focus') && b) return { view: 'project', id: b, params };
  if (a === 'cloud') return { view: b && isTab(b) ? b : 'overview', params };
  return { view: isTab(a) ? a : 'overview', params };
}

export const href = {
  tab: (t: Tab, params?: Record<string, string>) => `#campaign${t === 'overview' ? '' : `/${t}`}${params ? `?${new URLSearchParams(params)}` : ''}`,
  project: (id: string) => `#campaign/p/${encodeURIComponent(id)}`,
};

export function go(hash: string) {
  if (location.hash !== hash) location.hash = hash;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const sync = () => { if (/^#campaign(?:\/|\?|$)/.test(location.hash)) setRoute(parse(location.hash)); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return route;
}
