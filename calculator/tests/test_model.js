// 回测基准：阿芙&芭乐 + 不良人（按 BI 门店折算到最新全国门店）测鹅鸭杀。基准存在 model_baseline.json。
// 用法: node tests/test_model.js   （数据或算法变了用 PRINT_BASELINE=1 重写基准，并在 README 写明原因）
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..');
function load(){
  const ctx={BUILTIN:JSON.parse(fs.readFileSync(path.join(ROOT,'data','data.json'),'utf8')),store:{overrides:{},custom:[]},console,Intl,Math,Date,Set,Map,Number,String,Object,Array,JSON,isNaN};
  ctx.S={sel:new Set(),N:7,stores:1969,rate:100,price:null,adj:100,scale:true,back:'',name:'',level:'A',tag:'纯产品',method:'curve',weights:{},benchPrices:{},adjustReason:'',submitted:null,submissionReason:'',launch:''};
  vm.createContext(ctx);
  for(const f of ['core.js','materials-core.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,'src',f),'utf8')+'\n;globalThis.__x=1',ctx,{filename:f});
  vm.runInContext('buildData()',ctx);
  return ctx;
}
module.exports={load};
if(require.main===module){
  const c=load();let ok=true;
  const P=n=>vm.runInContext(`DATA.find(p=>p.name===${JSON.stringify(n)})`,c);
  const a=P('阿芙&芭乐上新'),b=P('不良人联名项目'),g=P('鹅鸭杀联名项目');
  const NET=c.BUILTIN.network.stores7,got={};
  const base=process.env.PRINT_BASELINE?{}:JSON.parse(fs.readFileSync(path.join(__dirname,'model_baseline.json'),'utf8'));
  for(const N of [7,14,30,60]){
    const A=(c.actualCum(a,N).v*NET/a.store+c.actualCum(b,N).v*NET/b.store)/2,back=c.actualCum(g,N);got[N]=[A,back.v,back.ext];
    console.log(`D${N}`.padEnd(4),'目标',(A/1e4).toFixed(1)+'万',back.ext?'外推对照':'对照',(back.v/1e4).toFixed(1)+'万');
    if(process.env.PRINT_BASELINE)continue;const [t,act,ext]=base[N];
    if(Math.abs(A-t)>.01||Math.abs(back.v-act)>.01||back.ext!==ext){ok=false;console.log('  ✗ 与基准不一致')}
  }
  // compute()（曲线法）里的对标同期实际 A：两对标等权、按门店折算，应等于上面的 D7 值
  c.S.sel=new Set([a.id,b.id]);c.S.N=7;c.S.stores=NET;
  const R=vm.runInContext('compute()',c);
  if(Math.abs(R.A-got[7][0])>.01){ok=false;console.log('compute() 与回测不一致',R.A,got[7][0])}
  if(R.method!=='curve'||!(R.modelTarget>0)||Math.abs(R.modelTarget-R.C)>1e-9){ok=false;console.log('曲线法模型值应等于 C',R.modelTarget,R.C)}
  // 其他天数 = 同一曲线 × 提报/模型比例
  c.S.submitted=Math.round(R.modelTarget*1.1);const R2=vm.runInContext('compute()',c);
  if(Math.abs(c.targetAt(R2,14)/c.chartForecastCum(R2,14)-R2.target/R2.modelTarget)>1e-9)ok=false;
  if(c.targetAt(R2,7)!==R2.target)ok=false;
  const single=c.fit([[7,1e6]]);if(single.k!==-.15||single.B!==0||Math.abs(c.cumF(single,7)-1e6)>.01)ok=false;
  for(const p of vm.runInContext('DATA',c))for(let i=1;i<p.pts.length;i++)if(p.pts[i][1]<p.pts[i-1][1]){console.log('累计值不递增:',p.name);ok=false}
  if(process.env.PRINT_BASELINE){fs.writeFileSync(path.join(__dirname,'model_baseline.json'),JSON.stringify(got));console.log('baseline written')}
  console.log(ok?'PASS':'FAIL');process.exit(ok?0:1);
}
