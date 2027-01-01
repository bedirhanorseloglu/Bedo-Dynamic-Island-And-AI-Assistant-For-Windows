import React from 'react';
import { ChevronRight, Plus, UploadCloud } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import { useI18n } from '../../i18n';
import './drop-sources.css';

export default function DropSources({ onPick, onReceive, dragging }) {
  const { t, lang } = useI18n();
  const tr = lang === 'tr';
  return (
    <div className="drop-sources">
      <button type="button" className="drop-source drop-source-pick" onClick={onPick}>
        <span className="drop-source-icon"><UploadCloud size={21} strokeWidth={1.8}/></span>
        <span className="drop-source-copy">
          <strong>{dragging ? t('drop.release') : tr ? 'Dosya ekle' : 'Add files'}</strong>
          <span>{tr ? 'Buraya sürükle veya bilgisayardan seç' : 'Drag here or choose from your computer'}</span>
        </span>
        <Plus size={17}/>
      </button>
      {onReceive && (
        <button type="button" className="drop-source" onClick={onReceive}>
          <RealAppIcon sc={{ type: 'whatsapp' }} size={34}/>
          <span className="drop-source-copy">
            <strong>{tr ? 'WhatsApp’tan al' : 'From WhatsApp'}</strong>
            <span>{tr ? 'Bu cihazdaki son ekleri gör' : 'Browse recent attachments on this device'}</span>
          </span>
          <ChevronRight size={17}/>
        </button>
      )}
    </div>
  );
}
