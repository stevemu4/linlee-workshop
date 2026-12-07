// Each box contains floor(pack / styles) or one more of each style.
export function mixCases(names, preferred, cases, pack) {
  const size=names.length;
  if(!size)return {lines:[]};
  const base=Math.floor(pack/size), extra=pack%size, total=cases*pack;
  function feasible(n) {
    const low=n*base,high=n*(base+(extra?1:0));
    return names.every(v=>v.min<=high) && names.reduce((s,v)=>s+Math.max(low,v.min),0)<=n*pack;
  }
  if(!feasible(cases)) {
    let a=cases+1,b=Math.max(1,a);
    while(!feasible(b)&&Number.isSafeInteger(b*2*pack))b*=2;
    if(!feasible(b))return {error:'款式最低起订量超出可计算范围'};
    while(a<b){const m=Math.floor((a+b)/2);if(feasible(m))b=m;else a=m+1;}
    return {error:'均匀混装需至少 '+a+' 箱，当前差 '+(a-cases)+' 箱；请调整单链或铺货',minCases:a};
  }
  const low=cases*base,high=cases*(base+(extra?1:0));
  const initial=names.map(v=>Math.max(v.min,low));
  const qty=initial.slice(), order=[preferred,...qty.map((_,i)=>i).filter(i=>i!==preferred)];
  let left=total-qty.reduce((a,b)=>a+b,0);
  for(const i of order){const add=Math.min(left,high-qty[i]);qty[i]+=add;left-=add;}
  return {base,extra,low,high,order,lines:names.map((v,i)=>({...v,quantity:qty[i],plusCases:qty[i]-low,initial:initial[i]}))};
}
