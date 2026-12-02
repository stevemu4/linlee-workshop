import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createProjectStore} from '../server/cloud-projects.mjs';
import {createTeamStore} from '../server/campaign-team.mjs';

test('selected local project and tools publish together, require membership and survive a retry',t=>{
  const root=mkdtempSync(join(tmpdir(),'workshop-share-'));
  const files=createProjectStore(join(root,'tools.sqlite')),team=createTeamStore(join(root,'board.sqlite'));
  t.after(()=>{files.close();team.close();rmSync(root,{recursive:true});});
  const account=randomUUID(),id='device-'+randomUUID(),owner='team:marketing';
  const data=Buffer.from('test fixture'),hash=createHash('sha256').update(data).digest('hex');
  const input={id,name:'本机验收',base:null,tools:['briefing'],chunks:[hash],history:[
    {op:'createProject',now:'2026-11-25 09:00:00',payload:{id,name:'本机验收',ownerId:'device-owner',template:'launch',launchDate:'2026-12-01'}},
    {op:'setNodeStatus',now:'2026-11-25 09:05:00',payload:{nodeId:id+'-N01',note:'已核对'}},
    {op:'updateProject',now:'2026-11-25 09:06:00',payload:{projectId:id,name:'本机验收 · 改名',launchDate:'2026-12-05',shiftNodes:true,team_自媒体:'u03'}},
    {op:'updateNode',now:'2026-11-25 09:07:00',payload:{nodeId:id+'-N02',dueDate:'2026-11-30'}},
    {op:'saveBudgetLine',now:'2026-11-25 09:08:00',payload:{projectId:id,category:'投放',item:'达人',budget:100000}}
  ]};
  const publish=()=>files.publish(owner,input,team,account);
  assert.throws(publish,/绑定/);
  team.bind('admin',account,'u01',null);
  assert.throws(publish,/分片/);
  assert.equal(team.snapshot().data.projects.length,0);
  files.stage(owner,hash,data);
  const result=publish();
  assert.equal(publish().revision,result.revision);
  assert.equal(team.snapshot().rev,1);
  assert.equal(team.snapshot().data.nodes[0].note,'已核对');
  assert.equal(team.snapshot().data.projects[0].ownerId,'u01');
  assert.equal(team.snapshot().data.projects[0].name,'本机验收 · 改名');
  assert.equal(team.snapshot().data.projects[0].launchDate,'2026-12-05');
  assert.equal(team.snapshot().data.nodes[1].dueDate,'2026-11-30');
  assert.equal(team.snapshot().data.budgetLines[0].budget,100000);
  assert.deepEqual(files.read(owner,id).chunks,[hash]);
});
