import {execFileSync} from 'node:child_process';
import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
execFileSync('python3',['calculator/scripts/build_page.py'],{stdio:'inherit'});
mkdirSync('public/calculator',{recursive:true});
// The standalone document omits explicit head tags; inject after its title.
writeFileSync('public/calculator/index.html',readFileSync('calculator/dist/index.html','utf8').replace('</title>','</title>'));

mkdirSync('public/copydesk',{recursive:true});
const rules=JSON.parse(readFileSync('copydesk/brand-rules.json','utf8'));
const copydesk=readFileSync('copydesk/index.html','utf8').replace(/const BRAND_RULES = .*?;\nconst ruleById/, 'const BRAND_RULES = '+JSON.stringify(rules).replace(/</g,'\\u003c')+';\nconst ruleById');
writeFileSync('public/copydesk/index.html',copydesk);

// Authenticated popup adapter for the standalone calculator; existing API and OAuth unchanged.
for(const [source,target] of [['index.html','calculator-reader.html'],['core.js','calculator-reader-core.js'],['reader.js','calculator-reader.js']]){
  copyFileSync('feishu-reader/'+source,'public/'+target);
}
copyFileSync('feishu-reader/inline.html','public/calculator-reader-inline.html');
writeFileSync('public/calculator-reader-inline.js',['core.js','inline.js'].map(file=>readFileSync('feishu-reader/'+file,'utf8')).join('\n'));

for(const [source,target] of [['index.html','calculator-ai.html'],['bridge.js','calculator-ai.js']]) copyFileSync('calculator-ai/'+source,'public/'+target);
