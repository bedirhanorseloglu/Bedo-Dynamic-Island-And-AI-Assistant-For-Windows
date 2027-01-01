import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Download, Search, X, RefreshCw, AlertCircle } from 'lucide-react';
import RemoveAttachment from './RemoveAttachment';
import {useTransferPosition} from './useTransferPosition';
import TransferRow from './TransferRow';
import { transferRows } from '../../drop/transferRows.mjs';
import { withTransferSources } from '../../drop/transferSources.mjs';
import RealAppIcon from '../../RealAppIcon';
import { useI18n } from '../../i18n';
import './whatsapp-transfers.css';

const transfer = async (action, id) => {
  try { return await window.twocode?.whatsappTransfer?.(action,id); }
  catch { return null; }
};
const logo = <RealAppIcon sc={{type:'whatsapp'}} size={17}/>;

export function TransferButton({onClick}) {
  const tr = useI18n().lang === 'tr';
  return <button className="drop-mini-btn wa-entry" type="button" onClick={onClick}>
    {logo}{tr ? 'WhatsApp’tan al' : 'From WhatsApp'}
  </button>;
}

export function TransferList({onBack,notifications,position}) {
  const {lang,locale}=useI18n();
  const tr=lang==='tr';
  const [rows,setRows]=useState();
  const [version,refresh]=useState(0);
  const [refreshing,setRefreshing]=useState(false);
  const refreshStarted=React.useRef(null);
  function refreshList(){
    refreshStarted.current=performance.now();
    setRefreshing(true);
    refresh(v=>v+1);
  }
  const [busy,setBusy]=useState(false);
  const [removal,setRemoval]=useState(null);
  function finishRemoval(result){
    setRemoval(null);
    if(!result)return;
    if(result.removed)setMessage(tr?'Yerel kopya silindi.':'Local copy deleted.');
    else setMessage(tr?'Silinemedi. Dosya değişmiş veya kullanımda olabilir.':'Could not delete. The file may have changed or be in use.');
    refresh(v=>v+1);
  }
  const [message,setMessage]=useState('');
  const {list,remember,restore,filter,setFilter,query,setQuery,searching,setSearching}=useTransferPosition(position);
  useEffect(()=>{
    let live=true;
    let running=false, dirty=false;
    async function reload(){
      if(running){dirty=true;return;}
      running=true;
      do {
        dirty=false;
        const list=await transfer('list');
        if(live)setRows(old=>list || old || []);
      } while(live && dirty);
      running=false;
    }
    const unsubscribe=window.twocode?.onWhatsAppTransfersChanged?.(reload);
    let settle;
    reload().then(()=>{
      if(!live || refreshStarted.current===null)return;
      // Show results immediately, but let even a fast scan finish a visible turn.
      const elapsed=performance.now()-refreshStarted.current;
      settle=setTimeout(()=>{
        refreshStarted.current=null;
        setRefreshing(false);
      },Math.max(0,480-elapsed));
    });
    return ()=>{live=false;clearTimeout(settle);unsubscribe?.();};
  },[version]);
  const attributed=React.useMemo(()=>withTransferSources(rows,notifications),[rows,notifications]);
  const visible=attributed && transferRows(attributed,searching?'all':filter,query);
  React.useLayoutEffect(()=>{restore(visible);});
  const dates=React.useMemo(()=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric'}),[locale]);
  const sizes=React.useMemo(()=>new Intl.NumberFormat(locale,{maximumFractionDigits:1}),[locale]);
  const closeSearch=()=>{setQuery('');setSearching(false);};
  useEffect(()=>{
    if(!message || busy) return;
    const timer=setTimeout(()=>setMessage(''),3000);
    return ()=>clearTimeout(timer);
  },[message,busy]);
  async function perform(action,id) {
    if(busy) return;
    if(action==='open')remember(visible,id);
    if(action==='drag') {
      if(!await transfer(action,id)) setMessage(tr?'Dosya sürüklenemedi':'Could not drag file');
      return;
    }
    setBusy(true);
    setMessage(tr?'İşleniyor…':'Working…');
    const result=await transfer(action,id);
    setBusy(false);
    if(!result) return setMessage(tr?'Dosyaya erişilemedi. Listeyi yenile.':'File unavailable. Refresh the list.');
    if(action==='remove-start'){
      setMessage('');
      const row=rows.find(item=>item.id===id);
      if(row && (result.token||result.blocked))setRemoval({row,...result});
      return;
    }
    if(action==='share') return onBack();
    setMessage(action==='save' ? (tr?'Masaüstüne kaydedildi / ':'Saved to Desktop / ')+result : '');
  }
  const filters=[['all',tr?'Tümü':'All'],['image',tr?'Görseller':'Images'],['docs',tr?'Belgeler':'Documents']];
  const searchLabel=tr?'Dosya, kişi veya grup ara':'Search files, contacts or groups';
  return <section className="wa-inbox" onWheel={e=>e.stopPropagation()}>
    {removal && <RemoveAttachment request={removal} tr={tr} transfer={transfer} onFinish={finishRemoval}/>}
    <div className="wa-toolbar">
      <button type="button" className="wa-back" onClick={onBack}
        aria-label={tr?'WhatsApp’tan Drop’a dön':'Back to Drop from WhatsApp'}>
        <ArrowLeft size={16} aria-hidden="true"/>{logo}<strong>WhatsApp</strong>
      </button>
      {searching ? <div className="wa-search">
        <Search size={14} aria-hidden="true"/>
        <input type="search" autoFocus value={query} aria-label={searchLabel}
          onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();closeSearch();}}}
          onChange={e=>setQuery(e.target.value)} placeholder={searchLabel}/>
        <button type="button" onClick={closeSearch} aria-label={tr?'Aramayı kapat':'Close search'}><X size={13}/></button>
      </div> :
        <div className="wa-tabs">{filters.map(([key,label])=>
          <button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</div>}
      {!searching && <button type="button" onClick={()=>setSearching(true)}
        aria-label={searchLabel}><Search size={15}/></button>}
      <button type="button" className="wa-refresh" disabled={busy || !rows || refreshing}
        aria-busy={refreshing} onClick={refreshList} aria-label={tr?'Yenile':'Refresh'}>
        <RefreshCw size={14} aria-hidden="true"/>
      </button>
    </div>
    <div className="wa-files" ref={list} onScroll={()=>remember(visible)} key={filter+':'+searching+':'+query}>
      {!rows ? (tr?'Yükleniyor…':'Loading…') : !rows.length ? (tr?'Bu bilgisayarda henüz WhatsApp eki bulunamadı.':'No WhatsApp attachments found on this computer yet.') :
        !visible.length ? (tr?'Eşleşen dosya yok.':'No matches.') : visible.map(row=>
          <TransferRow key={row.id} row={row} tr={tr} busy={busy} perform={perform}
            date={dates.format(row.time)} size={row.size>=1048576?sizes.format(row.size/1048576)+' MB':Math.ceil(row.size/1024)+' KB'}/>)}
    </div>
    {message && <span className="wa-status" role="status">{message}</span>}
  </section>;
}

export function TransferShortcut({banner}) {
  const tr=useI18n().lang==='tr';
  const [file,setFile]=useState(null);
  const [state,setState]=useState('');
  const {app,appId,body}=banner;
  useEffect(()=>{
    if(!/whatsapp/i.test([app,appId].join(' ')) || !/\.[a-z0-9]{2,5}\s*$/i.test(body || '')) return;
    let live=true;
    const find=()=>transfer('match',body).then(item=>{if(live && item)setFile(item);return item;});
    let timer;
    find().then(item=>{if(live && !item) timer=setTimeout(find,1400);});
    return ()=>{live=false;clearTimeout(timer);};
  },[app,appId,body]);
  if(!file) return null;
  const Icon=state==='done'?Check:state==='error'?AlertCircle:Download;
  const label=state==='done'?(tr?'Kaydedildi':'Saved'):state==='error'?(tr?'Tekrar dene':'Retry'):(tr?'Masaüstüne kaydet':'Save to desktop');
  return <button className="wa-save" type="button" title={label} aria-label={label}
    onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()}
    onClick={async e=>{
      e.stopPropagation();
      if(state==='working'||state==='done')return;
      setState('working');
      setState(await transfer('save',file.id)?'done':'error');
    }}><Icon size={15}/></button>;
}
