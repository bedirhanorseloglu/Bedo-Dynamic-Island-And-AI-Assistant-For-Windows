import React from 'react';
import { Check, Clipboard, Copy, Image, Text, Trash2, X } from 'lucide-react';
import './clips.css';

const filters = [
  ['all', 'clips.all', null],
  ['image', 'clips.images', Image],
  ['text', 'clips.texts', Text],
];

export default function ClipsTabView({ clipPreview, setClipPreview, t, handleCopyClip, copiedId, clipsFilter, setClipsFilter, clips, setClips }) {
  return (
  <div className="clips-glass-stage">
    {clipPreview ? (
      <div className="note-glass-card">
        <div className="note-glass-lightbox">
          <img
            src={clipPreview.thumb}
            alt={t('clips.copiedImageAlt')}
            className="note-lightbox-img"
          />
          <div className="note-lightbox-bar">
            <span className="note-lightbox-name">
              {clipPreview.dims || t('clips.image')} · {clipPreview.time}
            </span>
            <div className="note-lightbox-btns">
              <button
                type="button"
                className="note-glass-orb"
                onClick={() => handleCopyClip(clipPreview)}
                title={t('clips.copyImage')}
                aria-label={t('clips.copyImage')}
              >
                {copiedId === clipPreview.id ? <Check className="clip-confirm" size={13} /> : <Copy size={12} />}
              </button>
              <button
                type="button"
                className="note-glass-orb"
                onClick={() => setClipPreview(null)}
                title={t('common.close')}
                aria-label={t('clips.closePreview')}
              >
                <X size={12} />
              </button>
            </div>
          </div>
        </div>
      </div>
    ) : (
      <>
        <div className="clips-glass-topbar">
          <div className="clips-glass-filters" role="group" aria-label={t('dock.clips')}
            style={{ '--selection': filters.findIndex(([key]) => key === clipsFilter) }}>
            {filters.map(([key, label, Icon]) => (
              <button type="button" key={key} aria-pressed={clipsFilter === key}
                onClick={() => setClipsFilter(key)}>
                {Icon && <Icon size={13} aria-hidden="true" />}
                {t(label)}
              </button>
            ))}
          </div>

          {clips.length > 0 && (
            <button
              type="button"
              className="note-glass-orb is-danger"
              onClick={() => {
                setClips([]);
                setClipPreview(null);
                window.twocode?.clearClips?.();
              }}
              title={t('common.clear')}
              aria-label={t('clips.clearClipboard')}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>

        {(() => {
          const visibleClips = clips.filter((c) => {
            const kind = c.kind || 'text';
            return clipsFilter === 'all' || kind === clipsFilter;
          });
          if (visibleClips.length === 0) {
            return (
              <div className="clips-glass-empty">
                <Clipboard size={22} aria-hidden="true" />
                <span>{t('clips.empty')}</span>
              </div>
            );
          }
          return (
            <div className="clips-glass-list" key={clipsFilter}>
              {visibleClips.map((c) => {
                const isImage = c.kind === 'image' && c.thumb;
                const isCopied = copiedId === c.id;
                if (isImage) {
                  return (
                    <div
                      key={c.id}
                      className={`clips-glass-card is-image ${isCopied ? 'is-copied' : ''}`}
                    >
                      <button
                        type="button"
                        className="clips-image-open"
                        onClick={() => setClipPreview(c)}
                        title={t('clips.enlarge')}
                      >
                        <img src={c.thumb} alt="" className="clips-glass-thumb" />
                        <div className="clips-image-meta">
                          <span className="clips-image-dims">{c.dims || t('clips.image')}</span>
                          <span className="clips-glass-time">{c.time}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="note-glass-orb"
                        onClick={() => handleCopyClip(c)}
                        title={t('clips.copyImage')}
                        aria-label={t('clips.copyImage')}
                      >
                        {isCopied ? <Check className="clip-confirm" size={13} /> : <Copy size={12} />}
                      </button>
                    </div>
                  );
                }
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`clips-glass-card ${isCopied ? 'is-copied' : ''}`}
                    onClick={() => handleCopyClip(c)}
                  >
                    <span className="clips-glass-text">{c.text}</span>
                    <span className={`clips-glass-time ${isCopied ? 'is-copied' : ''}`}>
                      {isCopied ? <Check className="clip-confirm" size={13} /> : c.time}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })()}
      </>
    )}
  </div>
  );
}
