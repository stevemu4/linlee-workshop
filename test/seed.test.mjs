import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildSeedBoard,SEED_PROJECTS} from '../app/campaign/core/seed.js';
import {dashboardKpis,markBacklog,currentNode,budgetSummary} from '../app/campaign/core/metrics.js';
import {createProjectStore} from '../server/cloud-projects.mjs';
import {createTeamStore} from '../server/campaign-team.mjs';

const today='2026-11-26';

test('预置项目：16 个，日期、状态和预算都对得上',()=>{
  const {data}=buildSeedBoard(today);
  markBacklog(data);
  assert.equal(data.projects.length,SEED_PROJECTS.length);
  assert.ok(data.nodes.some(n => n.backlog));
  const by=name=>data.projects.find(p=>p.name.startsWith(name));
  assert.equal(by('芭乐 · 粉自心来').launchDate,'2027-02-12');
  assert.equal(by('龙井 × 以闪亮之名').launchDate,'2027-03-19');
  assert.equal(by('草莓').status,'进行中');
  assert.equal(by('粉芭乐').status,'已归档');
  const sp=by('春见柑'), lines=data.budgetLines.filter(l=>l.projectId===sp.id);
  assert.equal(budgetSummary(lines).budget,1000000);
  assert.equal(budgetSummary(lines).separate.budget,7000000);
  assert.equal(data.nodes.filter(n=>n.status==='done').length,0);
  assert.equal(data.logs.some(l=>l.detail.includes('→ 已完成')),false);
  const k=dashboardKpis(data,today);
  assert.equal(k.blockedNodes.length,1);
  assert.ok(k.overdueNodes.every(n=>!n.backlog));
  assert.equal(currentNode(data.nodes.filter(n=>n.projectId===sp.id)).stage,'创意提案');
});

test('预置的本机项目能原样上传到营销部共享',t=>{
  const root=mkdtempSync(join(tmpdir(),'seed-share-'));
  const files=createProjectStore(join(root,'tools.sqlite')),team=createTeamStore(join(root,'board.sqlite'));
  t.after(()=>{files.close();team.close();rmSync(root,{recursive:true});});
  const account=randomUUID();team.bind('admin',account,'u01',null);
  const {data,history}=buildSeedBoard(today);
  for(const p of data.projects){
    const bytes=Buffer.from(p.id),hash=createHash('sha256').update(bytes).digest('hex');
    files.stage('team:marketing',hash,bytes);
    files.publish('team:marketing',{id:p.id,name:p.name,base:null,tools:['briefing'],chunks:[hash],history:history[p.id]},team,account);
  }
  const shared=team.snapshot().data;
  assert.equal(shared.projects.length,data.projects.length);
  for(const p of data.projects){
    const a=data.nodes.filter(n=>n.projectId===p.id).map(n=>[n.name,n.status,n.dueDate,n.doneAt]);
    const b=shared.nodes.filter(n=>n.projectId===p.id).map(n=>[n.name,n.status,n.dueDate,n.doneAt]);
    assert.deepEqual(b,a,p.name);
    assert.equal(shared.projects.find(x=>x.id===p.id).status,p.status);
  }
});
