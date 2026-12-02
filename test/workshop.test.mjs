import test from 'node:test';
import assert from 'node:assert/strict';
import {linkCalculatorProject} from '../lib/workshop-project.mjs';
test('calculator handoff preserves identity without promoting forecast values to execution facts',()=>{
 const result=linkCalculatorProject([],{id:'calc-1',name:'测试项目',launch:'2026-12-01',target:999999});
 assert.equal(result.created,true);assert.equal(result.project.id,'calc-1');assert.match(result.project.source,/2026-12-01/);assert.doesNotMatch(JSON.stringify(result.project),/999999/);
});
test('reopening linked project preserves edited text, title, pictures and generated pages',()=>{
 const original={id:'calc-1',name:'手动标题',source:'手动修改',pages:[{image:'existing image'}]};
 const result=linkCalculatorProject([original],{id:'calc-1',name:'新测算名称',launch:'2027-01-01'});
 assert.equal(result.created,false);assert.equal(result.project,original);
});
test('different calculator project cannot select or overwrite another briefing',()=>{
 const original={id:'calc-1',source:'保留',pages:[]};const result=linkCalculatorProject([original],{id:'calc-2',name:'第二个',launch:''});
 assert.equal(result.created,true);assert.equal(result.project.id,'calc-2');assert.match(result.project.source,/待确认/);assert.equal(original.source,'保留');
});
