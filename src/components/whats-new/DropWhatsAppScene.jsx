import React from 'react';
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, FileText, Search, FolderDown, Plus, ArrowDownLeft } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import { DropShareView } from '../DropShareTab';
import { RealIslandShowcaseHost, RealExpandedIsland } from './RealIslandShowcaseHost';
import './drop-whatsapp.css';

const files = [
  {id:'plan', name:'Bodrum.pdf', size:2516582},
  {id:'photo', name:'Marina.jpg', size:924844, isImage:true}
];
const contacts = ['Deniz Kaya', 'Ece Aydın', 'Mert Can'];
const logo = <RealAppIcon sc={{type:'whatsapp'}} size={20}/>;

function Direction({tr, receive}) {
  return <span className="dw-direction">
    <span className={receive ? 'active' : ''}><ArrowDownLeft size={13}/>{tr ? 'Al' : 'Receive'}</span>
    <span className={receive ? '' : 'active'}><ArrowUpRight size={13}/>{tr ? 'Gönder' : 'Send'}</span>
  </span>;
}

export function ReceiveWhatsAppScene({step,langCode,appearance}) {
  const tr = langCode === 'tr';
  const pdf = {id:'notes',name:tr ? 'Ders Notları.pdf' : 'Lecture Notes.pdf',size:4404019};
  return <RealIslandShowcaseHost langCode={langCode}>
    <RealExpandedIsland activeTab="drop" {...appearance} langCode={langCode} blinkingEnabled={false}>
      {step === 3 ? <DropShareView files={[pdf,files[1]]} received={pdf.id}
        shareStatus={{running:true,url:'https://example.invalid/drop'}} fileAction={()=>logo}/> :
        <div className="dw-panel">
          <div className="dw-bar"><ArrowLeft size={16}/>{logo}<strong>WhatsApp</strong><Direction tr={tr} receive/></div>
          <div className={'dw-review dw-incoming' + (step ? ' chosen' : '')}>
            <span className="dw-doc"><FileText size={19}/></span>
            <div><strong>{pdf.name}</strong><small>{tr ? 'İndirilenler / 4,2 MB' : 'Downloads / 4.2 MB'}</small></div>
            {step ? <Check size={18}/> : <ChevronRight size={18}/>}
          </div>
          {step === 0 ? <button className="dw-pick"><FolderDown size={16}/>{tr ? 'Bilgisayardan seç' : 'Browse computer'}</button> :
            <button className={'dw-next' + (step === 2 ? ' pressed' : '')}><Plus size={16}/>{tr ? 'DropShare’e ekle' : 'Add to DropShare'}</button>}
        </div>}
    </RealExpandedIsland>
  </RealIslandShowcaseHost>;
}

function SharePanel({ tr, review }) {
  return <div className="dw-panel">
    <div className="dw-bar">
      <ArrowLeft size={16}/>{logo}<strong>WhatsApp</strong>
      <Direction tr={tr}/>
      <span className="dw-file"><FileText size={14}/>{files[0].name}<small>2.4 MB</small></span>
    </div>
    {review ? <>
      <div className="dw-review">
        <span className="dw-avatar">DK</span>
        <div><small>{tr ? 'Alıcı' : 'Recipient'}</small><strong>{contacts[0]}</strong></div>
        <Check size={18}/>
      </div>
      <button className="dw-next">{tr ? 'WhatsApp’ta devam et' : 'Continue in WhatsApp'}<ArrowUpRight size={15}/></button>
    </> : <>
      <div className="dw-search"><Search size={14}/>{tr ? 'Kişi veya grup ara' : 'Search contacts or groups'}</div>
      <div className="dw-people">
        {contacts.map((name,i) => <button key={name}>
          <span className="dw-avatar">{name.split(' ').map(x=>x[0]).join('')}</span>
          {name}<ChevronRight size={12}/>
        </button>)}
      </div>
    </>}
  </div>;
}

export function DropWhatsAppScene({step,langCode,appearance}) {
  return <RealIslandShowcaseHost langCode={langCode}>
    <RealExpandedIsland activeTab="drop" {...appearance} langCode={langCode} blinkingEnabled={false}>
      {step < 2 ? <DropShareView files={files} shareStatus={{running:true,url:'https://example.invalid/drop'}}
        fileAction={item => <button className={'drop-icon-btn dw-share' + (step && item.id === 'plan' ? ' selected' : '')}>
          {logo}
        </button>}/> : <SharePanel tr={langCode === 'tr'} review={step === 3}/>}
    </RealExpandedIsland>
  </RealIslandShowcaseHost>;
}
