import { people } from './people.js';

const related = ['nodes', 'collabs', 'assets', 'budgetLines', 'logs', 'dailySummaries'];

export function loadCampaignData(storage, key, date = new Date()) {
  const today = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((v) => String(v).padStart(2, '0')).join('-');
  const raw = storage.getItem(key);
  if (raw === null) return {
    meta: { today, source: 'local' }, people: structuredClone(people),
    projects: [], nodes: [], collabs: [], assets: [], budgetLines: [], logs: [], dailySummaries: [],
  };
  const data = JSON.parse(raw);
  if (!data?.meta?.today || !['people', 'projects', ...related].every((k) => Array.isArray(data[k]))) {
    throw new Error('本浏览器里的项目数据读不出来。');
  }
  if (data.meta.source === 'mock') {
    const seeded = new Set(data.projects.filter((p) =>
      /^P0[1-9]$/.test(p.id) && p.chatId === 'oc_mock_' + p.id.toLowerCase()
    ).map((p) => p.id));
    data.projects = data.projects.filter((p) => !seeded.has(p.id));
    for (const name of related) data[name] = data[name].filter((row) => !seeded.has(row.projectId));
    data.meta = { today, source: 'local' };
    storage.setItem(key, JSON.stringify(data));
  }
  data.meta.today = today;
  return data;
}
