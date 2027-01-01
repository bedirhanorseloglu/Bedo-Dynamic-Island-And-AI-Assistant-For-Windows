import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, GripVertical, Plus, Trash2 } from 'lucide-react';
import { fileKind, transferTitle } from '../../drop/transferRows.mjs';

import {transferThumbnail} from './transferThumbnail';
import FileBadge from './FileBadge';

function FileArt({row, kind}) {
  const ref=useRef(null);
  const [src,setSrc]=useState('');
  useEffect(()=>{
    if (kind!=='image' || src) return;
    let live=true;
    const observer=new IntersectionObserver(([item])=>{
      if (!item.isIntersecting || !live) return;
      observer.disconnect();
      transferThumbnail(row,()=>live)
        .then(url=>{ if(live && url) setSrc(url); }).catch(()=>{});
    });
    observer.observe(ref.current);
    return ()=>{live=false;observer.disconnect();};
  },[row.id,kind,src]);
  return <FileBadge kind={kind} src={src} hostRef={ref}/>;
}

export default function TransferRow({row, tr, date, size, busy, perform}) {
  const kind=fileKind(row.name);
  const action=(key,label,Icon)=><button type="button" className={key==='remove-start'?'wa-trash':undefined} disabled={busy} aria-label={label+' '+row.name}
    title={label} onClick={()=>perform(key,row.id)}><Icon size={15}/></button>;
  return <div className="wa-row" draggable={!busy} onDragStart={e=>{
    e.preventDefault();
    e.stopPropagation();
    perform('drag',row.id);
  }}>
    <FileArt row={row} kind={kind}/>
    <div className="wa-info">
      <strong aria-label={row.name}>{transferTitle(row.name,tr)}</strong>
      <span>{date}<span>{size}</span>{row.sourceLabel &&
        <span className="wa-source" title={row.sourceLabel} dir="auto">{row.sourceLabel}</span>}</span>
    </div>
    <GripVertical className="wa-grip" size={15}/>
    <div className="wa-actions" draggable={false} onDragStart={e=>{e.preventDefault();e.stopPropagation();}}>
      {row.preview && action('open',tr?'Aç':'Open',Eye)}
      {action('save',tr?'Masaüstüne kaydet':'Save to desktop',Download)}
      {action('share',tr?'QR paylaşımına ekle':'Add to QR sharing',Plus)}
      {action('remove-start',tr?'Bu bilgisayardan sil':'Delete from this PC',Trash2)}
    </div>
  </div>;
}

