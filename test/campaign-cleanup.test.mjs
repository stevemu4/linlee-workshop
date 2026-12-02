import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCampaignData } from '../app/campaign/core/local-data.js';
import { createMockData } from '../app/campaign/core/mock.js';
import { createProject } from '../app/campaign/core/actions.js';

const key = 'linlee.campaign.demo.v04';
function store(data) {
  const values = new Map(data ? [[key, JSON.stringify(data)]] : []);
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
}

test('新浏览器和已保存的空项目列表都从零开始', () => {
  const empty = loadCampaignData(store(), key);
  assert.equal(empty.projects.length, 0);
  assert.ok(empty.people.length);
  assert.deepEqual(loadCampaignData(store(empty), key), empty);
});

test('旧浏览器一次清除九个示例项目和关联数据，保留自建和导入的同名项目', () => {
  const data = createMockData();
  const sample = data.projects[0];
  const form = {name: sample.name, template: sample.template, launchDate: sample.launchDate, budgetWan: '2'};
  const ctx = {operatorId: sample.ownerId, today: data.meta.today, now: data.meta.today, source: 'web'};
  const created = createProject(data, form, ctx);
  const imported = createProject(data, {...form, id: 'calculator-123'}, ctx);
  const keep = new Set([created.id, imported.id]);
  const storage = store(data);
  const clean = loadCampaignData(storage, key);
  assert.deepEqual(clean.projects, [imported, created]);
  for (const k of ['nodes','collabs','assets','budgetLines','logs','dailySummaries']) {
    assert.deepEqual(clean[k], data[k].filter(row => keep.has(row.projectId)));
  }
  assert.deepEqual(JSON.parse(storage.getItem(key)), clean);
  assert.deepEqual(loadCampaignData(storage, key), clean);
});
