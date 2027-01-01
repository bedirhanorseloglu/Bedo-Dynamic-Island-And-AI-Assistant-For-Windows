import React from 'react';
import { FolderOpen, GripVertical, Smartphone, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { fileKind } from '../../drop/transferRows.mjs';
import FileBadge from './FileBadge';
import './drop-file-list.css';

export default function DropFileList({ files, received, getPreview, onPreview, onChange, fileAction, formatSize }) {
  const { t, lang } = useI18n();
  const tr = lang === 'tr';
  return (
    <div className="drop-shelf" role="list" aria-label={tr ? 'Dosyalar' : 'Files'} onWheel={e => e.stopPropagation()}>
      {files.map(item => {
        const thumb = getPreview(item);
        const kind = item.isImage ? 'image' : fileKind(item.name);
        const dot = item.name.lastIndexOf('.');
        const ext = dot > 0 && item.name.length - dot <= 10 ? item.name.slice(dot) : '';
        const badge = <FileBadge kind={kind} src={thumb}/>;
        return (
          <div key={item.id} role="listitem" className={'drop-file' + (received === item.id ? ' is-new' : '')}
            draggable onDragStart={e => {
              e.preventDefault();
              e.stopPropagation();
              window.twocode?.startDropDrag?.(item.path);
            }}>
            {thumb ? <button type="button" className="drop-file-preview" aria-label={t('drop.preview') + ' ' + item.name}
              onClick={() => onPreview({...item, thumbUrl:thumb})}>{badge}</button> : badge}
            <div className="drop-file-copy">
              <strong aria-label={item.name} title={item.name}>
                <span>{ext ? item.name.slice(0,-ext.length) : item.name}</span>{ext}
              </strong>
              <small>{formatSize(item.size)}
                {item.source === 'phone' && <span><Smartphone size={11}/>{tr ? 'Telefon' : 'Phone'}</span>}
              </small>
            </div>
            <div className={'drop-file-tools' + (fileAction ? ' is-showcase' : '')}
              onDragStart={e => { e.preventDefault(); e.stopPropagation(); }}>
              {fileAction?.(item)}
              <button type="button" aria-label={t('drop.showInFolder') + ' ' + item.name} title={t('drop.showInFolder')}
                onClick={() => window.twocode?.openDropFile?.(item.path)}><FolderOpen size={14}/></button>
              <button type="button" aria-label={t('drop.remove') + ' ' + item.name} title={t('drop.remove')}
                onClick={async () => {
                  const result = await window.twocode?.removeDropFile?.(item.id);
                  if (Array.isArray(result)) onChange(result);
                }}><X size={14}/></button>
            </div>
            <GripVertical className="drop-file-grip" size={15} aria-hidden="true"/>
          </div>
        );
      })}
    </div>
  );
}
