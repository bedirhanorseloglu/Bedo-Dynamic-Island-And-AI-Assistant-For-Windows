// Keep just the small preview in React. Decode one cached image at a time.
let queue=Promise.resolve();
export function transferThumbnail(row,visible){
  const fetch=()=>window.twocode?.whatsappTransfer?.('thumbnail',row.id);
  if(!row.cached)return Promise.resolve(fetch());
  const task=queue.then(async()=>{
    if(!visible())return;
    const bytes=await fetch();
    if(!bytes?.byteLength || !visible())return;
    const bitmap=await createImageBitmap(new Blob([bytes]),{resizeWidth:88,resizeQuality:'medium'});
    try{
      const canvas=document.createElement('canvas');
      canvas.width=88;
      canvas.height=Math.min(176,bitmap.height);
      canvas.getContext('2d').drawImage(bitmap,0,(canvas.height-bitmap.height)/2);
      return canvas.toDataURL('image/png');
    }finally{bitmap.close();}
  });
  queue=task.then(()=>{},()=>{});
  return task;
}
