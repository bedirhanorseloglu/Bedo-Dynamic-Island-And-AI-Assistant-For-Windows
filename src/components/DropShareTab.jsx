import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FolderOpen, Plus, QrCode, Trash2, UploadCloud, X } from 'lucide-react';
import DropFileList from './drop/DropFileList';
import DropSources from './drop/DropSources';
import { useDropShelf } from './drop/useDropShelf';
import { TransferList, TransferButton } from './drop/WhatsAppTransfers';
import { generateQrMatrix } from '../qrGenerator';
import { useI18n } from '../i18n';

import { dropSize } from '../drop/dropSize.mjs';

function buildQrSvgPath(matrix) {
  if (!matrix || !matrix.length) return '';
  let d = '';
  for (let y = 0; y < matrix.length; y++) {
    const row = matrix[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x]) {
        d += `M${x},${y}h1v1h-1z`;
      }
    }
  }
  return d;
}

export default function DropShareTab({notifications,visible=true,position}) {
  const shelf = useDropShelf();
  const [inbox, setInbox] = useState(()=>Boolean(position?.current));
  const [shareStatus, setShareStatus] = useState({ running: false, url: '', lanIp: '', port: 0 });

  useEffect(() => {
    let active = true;
    window.twocode?.getDropShareStatus?.().then(async (st) => {
      if (!active) return;
      if (st?.running) {
        setShareStatus(st);
      } else {
        const started = await window.twocode?.toggleDropShareServer?.(true);
        if (active && started) setShareStatus(started);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (inbox && visible) return <TransferList notifications={notifications} position={position} onBack={() => {
    if(position)position.current=null;
    setInbox(false);
  }} />;
  return <DropShareView {...shelf} shareStatus={shareStatus} setShareStatus={setShareStatus}
    openInbox={() => setInbox(true)} />;
}

export function DropShareView({ files, setFiles, received, settle, shareStatus, setShareStatus, fileAction, openInbox }) {
  const { t, lang } = useI18n();
  const [isDragOver, setIsDragOver] = useState(false);
  const [busyToggle, setBusyToggle] = useState(false);
  const [previewItem, setPreviewItem] = useState(null);
  const dragDepthRef = useRef(0);

  const qrData = useMemo(() => {
    if (!shareStatus.running || !shareStatus.url) return null;
    try {
      const matrix = generateQrMatrix(shareStatus.url);
      return { size: matrix.length, path: buildQrSvgPath(matrix) };
    } catch {
      return null;
    }
  }, [shareStatus.running, shareStatus.url]);

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    const paths = window.twocode?.getDroppedFilePaths?.(e.dataTransfer?.files) || [];
    if (paths.length) {
      const updated = await window.twocode?.addDropFiles?.(paths);
      if (Array.isArray(updated)) setFiles(updated);
    }
  };

  const handlePickFiles = async () => {
    const updated = await window.twocode?.pickDropFiles?.();
    if (Array.isArray(updated)) setFiles(updated);
  };

  const handleToggleShare = async () => {
    if (busyToggle) return;
    setBusyToggle(true);
    try {
      const next = await window.twocode?.toggleDropShareServer?.(!shareStatus.running);
      if (next) setShareStatus(next);
    } finally {
      setBusyToggle(false);
    }
  };

  const handleOpenFolder = () => {
    window.twocode?.openDropFolder?.();
  };

  const getItemPreviewUrl = (item) => {
    if (!item?.isImage || !shareStatus.running || !shareStatus.port || !shareStatus.token) return '';
    return `http://127.0.0.1:${shareStatus.port}/s/${shareStatus.token}/f/${encodeURIComponent(item.id)}?inline=1`;
  };

  return (
    <div
      className={`drop-share-view ${isDragOver ? 'is-drag-over' : received ? 'has-received' : ''}`}
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        if (!isDragOver && received) settle();
        setIsDragOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        if (!isDragOver) {
          if (received) settle();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <div className="drop-left-col">
        {shareStatus.running && qrData ? (
          <div className="drop-qr-card" title={shareStatus.url}>
            <svg
              className="drop-qr-svg"
              viewBox={`0 0 ${qrData.size} ${qrData.size}`}
              shapeRendering="crispEdges"
              aria-label="QR"
            >
              <rect width={qrData.size} height={qrData.size} fill="#ffffff" />
              <path d={qrData.path} fill="#090b10" />
            </svg>
            <span className="drop-qr-caption">{t('drop.scanToSend')}</span>
          </div>
        ) : (
          <div className="drop-zone-box">
            <button
              type="button"
              className="drop-pick-btn"
              onClick={handlePickFiles}
              title={t('drop.pickFileTitle')}
            >
              <span className="drop-float-icon">
                <UploadCloud size={22} strokeWidth={1.9} />
              </span>
              <span>{t('drop.drop')}</span>
            </button>
            <button
              type="button"
              className="drop-share-btn"
              onClick={handleToggleShare}
              disabled={busyToggle}
              title={t('drop.connectPhoneQr')}
            >
              <QrCode size={13} />
              <span>QR</span>
            </button>
          </div>
        )}
      </div>

      <div className={files.length ? 'drop-right-col drop-populated' : 'drop-right-col'}>
        {files.length === 0 ? (
          <DropSources onPick={handlePickFiles} onReceive={openInbox} dragging={isDragOver} />
        ) : (
          <>
            <div className="drop-header-row">
              <div className="drop-title-wrap">
                <span
                  className="drop-count-pill is-draggable"
                  draggable
                  onDragStart={(e) => {
                    e.preventDefault();
                    window.twocode?.startDropDrag?.(files.map((f) => f.path));
                  }}
                  title={t('drop.dragAllTitle')}
                >
                  {files.length}
                </span>
                <span className="drop-feedback" role="status">
                  {isDragOver ? t('drop.release') : received ? (
                    <><Check size={13} strokeWidth={2.5} aria-hidden="true" />{t('drop.added')}</>
                  ) : lang === 'tr' ? 'Dosyalar' : 'Files'}
                </span>
              </div>
              <div className="drop-header-actions">
                {openInbox && <TransferButton onClick={openInbox} />}
                <button
                  type="button"
                  className="drop-mini-btn is-batch"
                  onClick={handleOpenFolder}
                  title={t('drop.openFolderTitle')}
                >
                  <FolderOpen size={15} />
                  {!openInbox && <span>{t('drop.openFolder')}</span>}
                </button>
                <button type="button" className="drop-mini-btn" onClick={handlePickFiles} title={t('drop.add')}>
                  <Plus size={15} />
                </button>
                <button
                  type="button"
                  className="drop-mini-btn is-danger"
                  onClick={async () => {
                    const res = await window.twocode?.clearDropShelf?.();
                    if (Array.isArray(res)) setFiles(res);
                  }}
                  title={t('drop.clear')}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            <DropFileList files={files} received={received} fileAction={fileAction}
              formatSize={bytes => dropSize(bytes,lang)} getPreview={getItemPreviewUrl} onPreview={setPreviewItem} onChange={setFiles} />
          </>
        )}
      </div>

      {previewItem && (
        <div className="drop-preview-backdrop" onClick={() => setPreviewItem(null)}>
          <div className="drop-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drop-preview-stage">
              <img className="drop-preview-img" src={previewItem.thumbUrl} alt="" />
            </div>
            <span className="drop-preview-size-pill">{dropSize(previewItem.size,lang)}</span>
            <div className="drop-preview-float-actions">
              <button
                type="button"
                className="drop-preview-pill-btn"
                onClick={() => window.twocode?.openDropFile?.(previewItem.path)}
                title={t('drop.showInFolder')}
              >
                <FolderOpen size={13} />
              </button>
              <button
                type="button"
                className="drop-preview-pill-btn is-close"
                onClick={() => setPreviewItem(null)}
                title={t('drop.close')}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
