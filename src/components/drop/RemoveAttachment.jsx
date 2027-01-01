import React,{useEffect,useState,useRef} from 'react';
import {Trash2,Info} from 'lucide-react';
import {dropSize} from '../../drop/dropSize.mjs';
import './remove-attachment.css';

export default function RemoveAttachment({request,tr,transfer,onFinish}){
  const [blocked,setBlocked]=useState(request.blocked);
  const [last,setLast]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const token=useRef(request.token);
  const cancelButton=useRef(null);
  const {row}=request;
  useEffect(()=>{
    cancelButton.current?.focus();
    const timer=setTimeout(()=>setReady(true),450);
    return ()=>clearTimeout(timer);
  },[last,blocked]);
  function cancel(){
    if(busy)return;
    if(token.current)void transfer('remove-cancel',token.current);
    onFinish();
  }
  async function confirm(){
    if(busy||!ready)return;
    setBusy(true);
    const result=blocked?await transfer('remove-start',row.id):
      await transfer(last?'remove-final':'remove-next',token.current);
    if(result?.blocked){
      token.current=null;
      setBlocked(result.blocked);
      setLast(false);
      setBusy(false);
      return;
    }
    if(blocked&&result?.token){
      token.current=result.token;
      setReady(false);
      setBlocked(null);
      setBusy(false);
      return;
    }
    if(!last&&result?.token){
      token.current=result.token;
      setReady(false);
      setLast(true);
      setBusy(false);
      return;
    }
    token.current=null;
    onFinish(result || {failed:true});
  }
  const warning=row.cached
    ? (tr?'Bu önbellek kaydını silmek çevrimdışı erişimi etkileyebilir. WhatsApp eki tekrar indirebilir.':'Removing this cache entry may affect offline access. WhatsApp may download it again.')
    : (tr?'Yalnızca WhatsApp’ın bu bilgisayardaki aktarım dosyası silinir. Sohbet ve diğer kopyalar korunur.':'Only this local WhatsApp transfer will be deleted. The chat and other copies are kept.');
  const unknown=blocked==='unknown';
  const status=unknown?(tr?'WhatsApp’ın durumu doğrulanamadı':'Could not check WhatsApp'):
    blocked==='background'?(tr?'WhatsApp arka planda çalışıyor':'WhatsApp is running in the background'):
    (tr?'WhatsApp açık':'WhatsApp is open');
  const guidance=unknown?(tr?'Önbellek dosyası silinmedi. Windows işlem bilgilerine erişilemedi.':'The cache file was kept. Windows process details were unavailable.'):
    (tr?'Bu ek WhatsApp önbelleğinde. Saatin yanındaki WhatsApp simgesine sağ tıklayıp Çıkış’ı seç, ardından yeniden kontrol et.':'This is a cached attachment. Right-click WhatsApp in the Windows system tray, choose Quit, then check again.');
  return <div className="wa-remove" role="alertdialog" aria-modal="true" aria-labelledby="wa-remove-title"
    aria-describedby="wa-remove-file wa-remove-warning" onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}
    }}>
    <div className="wa-remove-heading">{blocked?<Info size={17}/>:<Trash2 size={17}/>}
      <strong id="wa-remove-title">{blocked?status:last?(tr?'Kalıcı olarak silinsin mi?':'Permanently delete?'):(tr?'Bu kopya silinsin mi?':'Delete this copy?')}</strong>
      {!blocked&&<span>{last?'2 / 2':'1 / 2'}</span>}
    </div>
    <div id="wa-remove-file"><bdi title={row.name}>{row.name}</bdi><span>{dropSize(row.size,tr?'tr':'en')}</span></div>
    <p id="wa-remove-warning">{blocked?guidance:last?(tr?'Bu kopya Geri Dönüşüm Kutusu’na taşınmadan silinecek. Bu işlem geri alınamaz.':'This copy will bypass the Recycle Bin. This cannot be undone.'):warning}</p>
    <div className="wa-remove-buttons">
      <button type="button" ref={cancelButton} disabled={busy} onClick={cancel}>{tr?'Vazgeç':'Cancel'}</button>
      <button type="button" className={last?'wa-permanent':''} disabled={busy||!ready} onClick={confirm}>
        {busy?'…':blocked?(tr?'Yeniden kontrol et':'Check again'):last?(tr?'Kalıcı olarak sil':'Delete permanently'):(tr?'Devam et':'Continue')}
      </button>
    </div>
  </div>;
}
