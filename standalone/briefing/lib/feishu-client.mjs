// Keep image bytes in this project's local backup. Only IDs/captions go to the model.
export async function loadFeishuImages(data,onProgress){
 const warnings=[...(data.warnings||[])],assets=data.assets||[];let done=0,next=0,totalBytes=0,nextRequestAt=0;
 async function worker(){while(next<assets.length){const asset=assets[next++];try{
  let r;for(let attempt=0;attempt<3;attempt++){
   const scheduled=Math.max(Date.now(),nextRequestAt);nextRequestAt=scheduled+260;if(scheduled>Date.now())await new Promise(resolve=>setTimeout(resolve,scheduled-Date.now()));
   r=await fetch('/api/feishu/media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:asset.ticket}),signal:AbortSignal.timeout(45000)});
   if(![429,502,503,504].includes(r.status)||attempt===2)break;await r.body?.cancel();await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
  }
  if(!r.ok){let error;try{error=await r.json()}catch{}throw new Error(error?.error||'图片读取失败')}
  const blob=await r.blob();if(blob.size>10*1024*1024)throw new Error('图片超过 10 MB');
  const bitmap=await createImageBitmap(blob);try{
   if(bitmap.width*bitmap.height>64000000)throw new Error('图片像素过大');
   const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   let image=canvas.toDataURL(blob.type==='image/jpeg'?'image/jpeg':'image/png',.88);
   if(image.length>1400000){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);image=canvas.toDataURL('image/jpeg',.9)}
   if(totalBytes+image.length>80*1024*1024)throw new Error('项目图片超过 80 MB，请拆分方案');
   totalBytes+=image.length;Object.assign(asset,{image,imageWidth:canvas.width,imageHeight:canvas.height,status:'ready'});
   if(blob.type==='image/gif')warnings.push('动态图片已使用首帧导入 PPT。');
  }finally{bitmap.close()}
 }catch(e){asset.status='failed';asset.error=e?.message||'图片读取失败'}finally{delete asset.ticket;onProgress(++done,assets.length)}}}
 await Promise.all(Array.from({length:Math.min(3,assets.length)},worker));
 const failed=assets.filter(x=>x.status==='failed');if(failed.length)warnings.push(`${failed.length} 张图片未导入：${[...new Set(failed.map(x=>x.error))].join('；')}`);
 return {...data,assets,warnings:[...new Set(warnings)],importedImageCount:assets.length-failed.length,failedImageCount:failed.length};
}
