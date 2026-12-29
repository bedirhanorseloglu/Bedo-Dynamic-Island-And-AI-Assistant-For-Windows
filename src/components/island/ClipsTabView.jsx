import React from 'react';
import { Check, Copy, Trash2, X } from 'lucide-react';
import NotificationText from '../../NotificationText';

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
                                    {copiedId === clipPreview.id ? <Check size={12} /> : <Copy size={12} />}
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
                              <div className="clips-glass-filters">
                                <button
                                  type="button"
                                  className={`clips-filter-pill ${clipsFilter === 'all' ? 'is-active' : ''}`}
                                  onClick={() => setClipsFilter('all')}
                                >
                                  {t('clips.all')}
                                </button>
                                <button
                                  type="button"
                                  className={`note-glass-orb ${clipsFilter === 'image' ? 'is-active' : ''}`}
                                  onClick={() => setClipsFilter('image')}
                                  title={t('clips.images')}
                                  aria-label={t('clips.images')}
                                >
                                  <span className="clips-apple-emoji"><NotificationText text="🖼️" /></span>
                                </button>
                                <button
                                  type="button"
                                  className={`note-glass-orb ${clipsFilter === 'text' ? 'is-active' : ''}`}
                                  onClick={() => setClipsFilter('text')}
                                  title={t('clips.texts')}
                                  aria-label={t('clips.texts')}
                                >
                                  <span className="clips-apple-emoji"><NotificationText text="📝" /></span>
                                </button>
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
                                    <span className="clips-empty-emoji"><NotificationText text="📋" /></span>
                                    <span>{t('clips.empty')}</span>
                                  </div>
                                );
                              }
                              return (
                                <div className="clips-glass-list">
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
                                            {isCopied ? <Check size={12} /> : <Copy size={12} />}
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
                                          {isCopied ? <Check size={12} /> : c.time}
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
