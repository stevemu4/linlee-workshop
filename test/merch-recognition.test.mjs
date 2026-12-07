import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecognitionHandler} from '../server/merch-recognition.mjs';
import {mergeImage} from '../public/merch/import-image.mjs';
import {ratioLabel} from '../public/merch/core.mjs';
import {preset} from '../public/merch/presets.mjs';

const stores={total:33,tiers:[5,9,7,10],ungraded:2};
test('识图保留未分级数及上线率，只按已分级样本算占比',()=>{
  const p=preset('peach'),out=mergeImage(p,{stores,items:[]},'ratio');
  assert.equal(out.base,33);assert.equal(out.rate,p.rate);assert.deepEqual(out.storeSource.tiers,stores.tiers);
  assert.equal(out.storeSource.ungraded,2);assert.equal(ratioLabel(out),'已分级样本占比');assert.equal(out.ratios.reduce((s,n)=>s+Math.round(n*100),0),10000);
  assert.notEqual(p.base,33);assert.throws(()=>mergeImage(p,{stores:{...stores,total:35},items:[]},'ratio'),/不符/);
  assert.throws(()=>mergeImage(p,{stores,items:[]},'confirmed'),/上线/);
});
test('识图补同名行、保留零价与缺失值、识别失败可继续编辑',()=>{
  const p=preset('wow'),before=p.items.length;
  const item={name:p.items[0].name,pack:null,cost:null,sale:0,single:null,boxes:[null,null,null,null]};
  const added={...item,name:'测试周边',sale:null};
  const out=mergeImage(p,{items:[item,added]},'skip');
  assert.equal(out.items.length,before+1);assert.equal(out.items[0].sale,0);assert.equal(out.items[0].pack,p.items[0].pack);
  assert.equal(out.items.at(-1).priceMode,'pending');assert.equal(out.items.at(-1).pack,null);assert.deepEqual(out.items.at(-1).boxes,added.boxes);
  assert.throws(()=>mergeImage(p,{items:[item,item]},'skip'),/重复行/);
});
test('识图路由限制账号和来源，只接受内嵌图片',async()=>{
  const handle=createRecognitionHandler(()=>{throw Error('unexpected upstream')});
  const env={DEEPSEEK_API_KEY:'test',PUBLIC_SITE_URL:'https://test.local'},account={id:'qa'};
  async function check(origin,id,picture,user=account){
    return (await handle({env,account:user,request:new Request('https://test.local/api/merch/recognize',{method:'POST',
      headers:{Origin:origin,'Content-Type':'application/json','X-Workshop-Account':id},body:JSON.stringify({image:picture})})})).status;
  }
  assert.equal(await check(env.PUBLIC_SITE_URL,'qa','',null),401);assert.equal(await check('https://unrelated.local','qa',''),403);
  assert.equal(await check(env.PUBLIC_SITE_URL,'other',''),403);assert.equal(await check(env.PUBLIC_SITE_URL,'qa','https://test.local/img'),400);
});
