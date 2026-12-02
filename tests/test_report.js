const assert=require('assert/strict'),fs=require('fs'),vm=require('vm'),{load}=require('./test_model');
const c=load();c.$=()=>({});c.formulaText=()=>'';
vm.runInContext(fs.readFileSync('src/report.js','utf8'),c);
vm.runInContext(`docLeads=()=>({first:22,later:27,lastMile:5,lockAll:false,ends:[14,30]});S.name='导出验收';S.launch='2026-12-10';S.N=30;S.sel=new Set(DATA.slice(0,3).map(p=>p.id));S.submitted=8000000;S.submissionReason='测试';`,c);
const out=vm.runInContext('docMarkdown(compute())',c);
assert(out.includes('GMV800万元'),out.slice(0,250));
assert(/全期30天[^\n]*\|800\|/.test(out));
console.log('PASS: report headline and N-day table match 800万元 target');
