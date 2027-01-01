// Use row units so that changes in island scale don't change the visible slot.
export function capturePosition(rows,top,id){
  if(!rows?.length)return {top:0};
  const selected=rows.findIndex(row=>row.id===id);
  const index=selected>=0?selected:Math.min(rows.length-1,Math.max(0,Math.round(top)));
  const {id:anchor,name,size,time}=rows[index];
  return {anchor,name,size,time,top,slot:index-top};
}

export function restorePosition(rows,position){
  if(!position?.anchor || !rows.length)return 0;
  let index=rows.findIndex(row=>row.id===position.anchor);
  if(index<0)index=rows.findIndex(row=>row.name===position.name &&
    row.size===position.size && row.time===position.time);
  const top=index<0?position.top:index-position.slot;
  return Math.max(0,Math.min(rows.length-1,top));
}
