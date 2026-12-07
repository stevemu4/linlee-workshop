import {useLayoutEffect,useRef} from 'react';
import type {Poster} from './preview';
const swatches = {
  lime:['#dcec79','#236340','#b6cf45','#f0f6af'],
  pink:['#ffd3d9','#753b50','#ed8ca7','#ffecdf'],
  blue:['#c4e7fb','#254e71','#89bdd9','#e5f6ff'],
  orange:['#ffda9a','#834b28','#f7a445','#fff0bf']
};
function paint(canvas:HTMLCanvasElement, p:Poster){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const w=canvas.width=p.shape==='landscape'?1040:760;
  const h=canvas.height=p.shape==='portrait'?940:p.shape==='square'?760:660;
  const [paper,ink,peel,flesh]=swatches[p.palette];
  ctx.fillStyle=paper;ctx.fillRect(0,0,w,h);
  function circle(x:number,y:number,r:number,color:string){
    ctx!.beginPath();ctx!.arc(x,y,r,0,Math.PI*2);ctx!.fillStyle=color;ctx!.fill();
  }
  function citrus(x:number,y:number,r:number,angle:number){
    ctx!.save();ctx!.translate(x,y);ctx!.rotate(angle);ctx!.scale(1,.88);
    circle(0,0,r,ink);circle(0,0,r*.96,peel);circle(0,0,r*.88,flesh);
    for(let i=0;i<10;i++){
      const a=Math.PI*i/5;
      ctx!.beginPath();ctx!.moveTo(6*Math.cos(a+.27),6*Math.sin(a+.27));
      ctx!.arc(0,0,r*.80,a+.024,a+.59);ctx!.closePath();ctx!.fillStyle=peel;ctx!.fill();
      for(let j=1;j<=5;j++){
        const t=a+.105*j;ctx!.beginPath();ctx!.moveTo(.23*r*Math.cos(t),.23*r*Math.sin(t));
        ctx!.lineTo(.74*r*Math.cos(t),.74*r*Math.sin(t));ctx!.strokeStyle=flesh;ctx!.lineWidth=1.6;ctx!.stroke();
      }
    }
    ctx!.restore();
  }
  // Two offset printing fields give each aspect ratio a foreground and a horizon.
  ctx.fillStyle=peel;ctx.beginPath();ctx.moveTo(0,h*.85);ctx.lineTo(w,h*.61);ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fill();
  citrus(w*.93,h*.77,w*.21,-.37);
  const cupX=w*.53, cupY=h*(p.space?.74:.65);
  const size=Math.min(w*.00128,h*.00112)*p.scale;
  ctx.save();ctx.translate(cupX,cupY);ctx.scale(size,size);ctx.rotate(.125);
  ctx.fillStyle=ink;ctx.globalAlpha=.15;ctx.beginPath();ctx.ellipse(40,164,170,24,-.12,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  ctx.fillStyle=ink;ctx.fillRect(54,-266,14,180);
  const cup=new Path2D();cup.moveTo(-111,-138);cup.lineTo(109,-138);cup.lineTo(78,141);cup.quadraticCurveTo(0,173,-76,141);cup.closePath();
  ctx.fillStyle='#fffbd8';ctx.fill(cup);ctx.save();ctx.clip(cup);
  const drink=ctx.createLinearGradient(0,-100,25,160);drink.addColorStop(0,flesh);drink.addColorStop(.58,peel);drink.addColorStop(1,paper);
  ctx.fillStyle=drink;ctx.fillRect(-118,-112,236,282);
  for(const [x,y] of [[-64,-97],[7,-91],[-39,-52]]){
    ctx.save();ctx.translate(x,y);ctx.rotate(-.27);ctx.fillStyle='#ffffff80';ctx.beginPath();ctx.roundRect(0,0,45,36,8);ctx.fill();ctx.restore();
  }
  citrus(91,56,60,.64);ctx.fillStyle='#ffffff65';ctx.fillRect(-88,-121,8,267);
  ctx.restore();ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.stroke(cup);
  ctx.fillStyle=flesh;ctx.beginPath();ctx.roundRect(-118,-145,236,16,7);ctx.fill();ctx.stroke();
  ctx.fillStyle=ink;ctx.textAlign='center';ctx.font='900 32px Helvetica Neue, sans-serif';ctx.fillText('LINLEE',-5,24);ctx.restore();
  citrus(w*.20,h*.82,w*.13,.24);
  ctx.fillStyle=ink;ctx.textAlign='left';
  const left=w*.067;ctx.font='bold 18px Helvetica Neue, sans-serif';ctx.fillText('LINLEE',left,h*.059);
  ctx.fillRect(left,h*.076,w-2*left,1.4);
  const top=p.space?h*.20:h*.155;
  ctx.font='800 '+Math.round(Math.min(w*.11,(w*.87)/Math.max(1,p.title.length)))+'px PingFang SC, sans-serif';
  ctx.textBaseline='middle';ctx.fillText(p.title,left,top,w*.87);
  ctx.font='600 20px PingFang SC, sans-serif';ctx.fillText(p.fruit+'  /  上新概念',left,top+h*.084);
  ctx.fillRect(left,h*.93,w-2*left,1.4);
  ctx.font='600 15px Helvetica Neue, sans-serif';ctx.fillText('LINLEE  /  CREATIVE STUDIO',left,h*.958);
}
export default function PosterArt({poster,onDownload}:{poster:Poster;onDownload?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{if(ref.current)paint(ref.current,poster)},[poster]);
  return <div className="studio-art"><canvas ref={ref} role="img" aria-label={poster.fruit+'饮品概念海报：'+poster.title}/>
    {onDownload&&<button type="button" onClick={()=>{const a=document.createElement('a');a.download=poster.title+'.png';a.href=ref.current!.toDataURL('image/png');a.click()}}>下载 PNG</button>}</div>;
}
