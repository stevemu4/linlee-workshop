import test from 'node:test';
import assert from 'node:assert/strict';
import {createTeamStore} from '../server/campaign-team.mjs';
test('role requests require approval; a title can change without granting another role or existing assignments',()=>{
 const store=createTeamStore(':memory:');
 try{
 const ask=(a,title)=>store.requestBinding(a,a,title);
 const first=ask('a','自媒体');assert.equal(store.member('a'),null);
 assert.equal(first.ticket,ask('a','自媒体').ticket);assert.throws(()=>store.apply('a',{op:'createProject'},false));
 store.withdraw('a',first.ticket);const next=ask('a','自媒体');const second=ask('b','自媒体');
 assert.throws(()=>store.review('admin','a',first.ticket,true));
 store.review('admin','a',next.ticket,true,'u03');
 assert.equal(store.member('a'),'u03');assert.throws(()=>store.review('admin','b',second.ticket,true,'u03'));
 store.review('admin','b',second.ticket,true);const person=store.member('b');
 assert.match(person,/^job-/);assert.equal(store.titleOf(person),'自媒体');
 assert.throws(()=>store.rename('a',person,'接管'));
 store.rename('b',person,'管理层');
 const actor=store.snapshot().data.people.find(p=>p.id===person);
 assert.equal(actor.role,'自媒体');assert.equal(actor.name,'管理层');assert.equal(store.member('b'),person);
 assert.equal(store.snapshot().data.people.find(p=>p.id==='u03').name,'周一鸣');
 const custom=ask('c','门店运营');store.review('admin','c',custom.ticket,false);assert.equal(store.requestFor('c').status,'declined');
 const retry=ask('c','门店运营');store.review('admin','c',retry.ticket,true);
 assert.equal(store.titleOf(store.member('c')),'门店运营');
 assert.throws(()=>ask('d',' '));assert.throws(()=>ask('d','x'.repeat(33)));
 }finally{store.close()}
});
