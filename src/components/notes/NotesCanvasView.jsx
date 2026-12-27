import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  List,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import NotificationText from '../../NotificationText.jsx';
import {
  DEFAULT_NOTE_ACCENT,
  canShowSummarize,
  countNoteWords,
  extractNotePreviewLabel,
  extractNoteSummaryLines,
  hexToRgba,
  joinNoteContent,
  splitNoteContent,
} from '../../notes/noteModel.mjs';
import './notes-canvas.css';

export default function NotesCanvasView({
  notesList,
  activeNote,
  activeNoteIndex,
  setActiveNoteIndex,
  onAddNote,
  onDeleteNote,
  onDeleteNoteAt,
  onUpdateActiveNote,
  onHandleFiles,
  onHandlePaste,
  onRemoveAttachment,
  onCopyAttachment,
  noteSummaryOpen,
  setNoteSummaryOpen,
  notePreviewAtt,
  setNotePreviewAtt,
  noteDragOver,
  setNoteDragOver,
  noteCopied,
  onCopyText,
  noteAttCopiedId,
  noteTextareaRef,
  noteFileInputRef,
  noteImageInputRef,
  suppressHoverCollapseUntilRef,
  t,
}) {
  const titleInputRef = useRef(null);
  const editorScrollRef = useRef(null);
  const [showSavedPulse, setShowSavedPulse] = useState(false);
  const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: false });
  const [aiMode, setAiMode] = useState('summary');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiNotice, setAiNotice] = useState('');
  const aiCacheRef = useRef(new Map());
  const aiRequestIdRef = useRef(0);
  const savedTimerRef = useRef(null);

  const noteText = activeNote?.text || '';
  const attachments = activeNote?.attachments || [];
  const accent = activeNote?.color || DEFAULT_NOTE_ACCENT;
  const { title, body } = useMemo(() => splitNoteContent(noteText), [noteText]);
  const wordCount = useMemo(() => countNoteWords(noteText), [noteText]);
  const hasText = noteText.trim().length > 0;
  const showSummarizePill = noteSummaryOpen || canShowSummarize(noteText);
  const showDeleteButton = hasText || attachments.length > 0 || notesList.length > 1;
  const summaryLines = useMemo(() => extractNoteSummaryLines(noteText), [noteText]);

  const accentVars = useMemo(
    () => ({
      '--note-accent': accent,
      '--note-accent-soft': hexToRgba(accent, 0.24),
      '--note-accent-tint': hexToRgba(accent, 0.1),
      '--note-accent-glow': hexToRgba(accent, 0.34),
      '--note-accent-border': hexToRgba(accent, 0.42),
    }),
    [accent],
  );

  useEffect(() => () => {
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
  }, []);

  const syncScrollEdges = () => {
    const el = editorScrollRef.current;
    if (!el) return;
    const top = el.scrollTop > 4;
    const bottom = el.scrollHeight - el.clientHeight - el.scrollTop > 4;
    setScrollEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  };

  useLayoutEffect(() => {
    const el = editorScrollRef.current;
    const textarea = noteTextareaRef?.current;
    if (textarea) {
      const prevScrollTop = el ? el.scrollTop : 0;
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.max(76, textarea.scrollHeight)}px`;
      if (el) el.scrollTop = prevScrollTop;
    }
    syncScrollEdges();
  }, [body, activeNote?.id, noteSummaryOpen, notePreviewAtt, noteTextareaRef]);

  useEffect(() => {
    const el = editorScrollRef.current;
    if (!el) return undefined;

    const handleNativeWheel = (e) => {
      if (el.scrollHeight <= el.clientHeight + 2) return;
      const rawDeltaY = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * el.clientHeight : e.deltaY;
      if (Math.abs(rawDeltaY) < 40) return;
      e.preventDefault();
      e.stopPropagation();
      const step = Math.sign(rawDeltaY) * Math.min(Math.abs(rawDeltaY) * 0.4, 34);
      el.scrollTop += step;
      syncScrollEdges();
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, [activeNote?.id, noteSummaryOpen, notePreviewAtt]);

  const triggerSavedPulse = () => {
    setShowSavedPulse(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setShowSavedPulse(false), 1400);
  };

  const runAiTransform = async (nextMode = aiMode) => {
    const clean = noteText.trim();
    if (!clean) return;
    setAiMode(nextMode);
    setAiNotice('');
    setNoteSummaryOpen(true);

    const cacheKey = `${activeNote?.id || 'default'}:${nextMode}:${clean}`;
    const cached = aiCacheRef.current.get(cacheKey);
    if (cached) {
      setAiResult(cached);
      setAiLoading(false);
      return;
    }

    if (!window.twocode?.transformNote) {
      setAiResult(null);
      setAiNotice(t('notes.aiNoKey'));
      setAiLoading(false);
      return;
    }

    const reqId = ++aiRequestIdRef.current;
    setAiLoading(true);
    try {
      const res = await window.twocode.transformNote({
        text: clean,
        mode: nextMode,
      });
      if (reqId !== aiRequestIdRef.current) return;
      if (res?.ok && res.formattedText) {
        aiCacheRef.current.set(cacheKey, res);
        setAiResult(res);
      } else {
        setAiResult(null);
        setAiNotice(res?.reason === 'no_api_key' ? t('notes.aiNoKey') : t('notes.aiError'));
      }
    } catch {
      if (reqId !== aiRequestIdRef.current) return;
      setAiResult(null);
      setAiNotice(t('notes.aiError'));
    } finally {
      if (reqId === aiRequestIdRef.current) {
        setAiLoading(false);
      }
    }
  };

  const applyAiResultToNote = () => {
    if (!aiResult?.formattedText) return;
    onUpdateActiveNote((n) => ({ ...n, text: aiResult.formattedText }));
    setNoteSummaryOpen(false);
    setAiResult(null);
    setAiNotice('');
    triggerSavedPulse();
  };

  const copyCurrentContent = () => {
    const payload = noteSummaryOpen && aiResult?.formattedText ? aiResult.formattedText : noteText;
    if (!payload.trim()) return;
    onCopyText(payload);
  };

  const commitNoteText = (nextTitle, nextBody) => {
    const nextText = joinNoteContent(nextTitle, nextBody);
    onUpdateActiveNote((n) => ({ ...n, text: nextText }));
    triggerSavedPulse();
  };

  const handleTitlePaste = (e) => {
    onHandlePaste?.(e);
    if (e.defaultPrevented) return;
    const pasted = e.clipboardData?.getData?.('text/plain');
    if (pasted && pasted.includes('\n')) {
      e.preventDefault();
      const { title: pTitle, body: pBody } = splitNoteContent(pasted);
      const mergedTitle = title ? `${title} ${pTitle}`.trim() : pTitle;
      const mergedBody = body ? `${pBody}\n${body}` : pBody;
      commitNoteText(mergedTitle, mergedBody);
      requestAnimationFrame(() => noteTextareaRef?.current?.focus());
    }
  };

  const handleBodyPaste = (e) => {
    onHandlePaste?.(e);
    if (e.defaultPrevented) return;
    if (!title && !body) {
      const pasted = e.clipboardData?.getData?.('text/plain');
      if (pasted && pasted.includes('\n')) {
        e.preventDefault();
        const { title: pTitle, body: pBody } = splitNoteContent(pasted);
        commitNoteText(pTitle, pBody);
      }
    }
  };

  const focusEditor = () => {
    setTimeout(() => {
      if (hasText && body) {
        noteTextareaRef?.current?.focus();
      } else {
        titleInputRef.current?.focus();
      }
    }, 35);
  };

  const renderAttachmentsStrip = () => {
    if (attachments.length === 0) return null;
    return (
      <div className="note-canvas-attachments">
        {attachments.map((att) => {
          const isVisual = Boolean(att.isImage && att.thumb);
          return isVisual ? (
            <div key={att.id} className="note-media-thumb-card">
              <button
                type="button"
                className="note-media-thumb-open"
                onClick={() => setNotePreviewAtt(att)}
                title={att.name || t('clips.enlarge')}
                aria-label={att.name || t('clips.enlarge')}
              >
                <img src={att.thumb} alt={att.name || ''} className="note-media-thumb-img" />
              </button>
              <div className="note-media-thumb-actions">
                <button
                  type="button"
                  className="note-media-thumb-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyAttachment(att);
                  }}
                  title={t('clips.copyImage')}
                  aria-label={t('notes.copyAttachment')}
                >
                  {noteAttCopiedId === att.id ? <Check size={9.5} /> : <Copy size={9.5} />}
                </button>
                <button
                  type="button"
                  className="note-media-thumb-btn is-danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveAttachment(att.id);
                  }}
                  aria-label={t('notes.removeAttachment')}
                >
                  <X size={9.5} />
                </button>
              </div>
            </div>
          ) : (
            <div key={att.id} className="note-file-pill">
              <button
                type="button"
                className="note-file-pill-open"
                onClick={() => window.twocode?.openNoteAttachment?.({
                  path: att.path || '',
                  thumb: att.thumb || '',
                })}
                title={t('notes.open')}
              >
                <FileText size={11.5} className="note-file-pill-icon" />
                <span className="note-file-pill-name">{att.name}</span>
              </button>
              <button
                type="button"
                className="note-file-pill-btn"
                onClick={() => onCopyAttachment(att)}
                title={t('notes.copyPath')}
                aria-label={t('notes.copyAttachment')}
              >
                {noteAttCopiedId === att.id ? <Check size={10} /> : <Copy size={10} />}
              </button>
              <button
                type="button"
                className="note-file-pill-btn is-danger"
                onClick={() => onRemoveAttachment(att.id)}
                aria-label={t('notes.removeAttachment')}
              >
                <X size={10} />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className={`note-canvas-stage ${noteDragOver ? 'is-drag-over' : ''}`}
      style={accentVars}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setNoteDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setNoteDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setNoteDragOver(false);
        if (e.dataTransfer?.files?.length) {
          onHandleFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={noteFileInputRef}
        type="file"
        multiple
        className="note-hidden-file-input"
        onChange={(e) => {
          onHandleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={noteImageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="note-hidden-file-input"
        onChange={(e) => {
          onHandleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Strip: Living Note Pills + Quiet Actions */}
      <div className="note-canvas-topbar">
        <div className="note-canvas-switcher" role="tablist" aria-label={t('notes.contentAria')}>
          {notesList.map((n, idx) => {
            const isActive = idx === activeNoteIndex;
            const dotColor = n.color || DEFAULT_NOTE_ACCENT;
            const fallbackLabel = t('notes.noteN', { n: idx + 1 });
            const pillLabel = extractNotePreviewLabel(n.text, fallbackLabel, 14);
            return (
              <button
                key={n.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`note-switcher-item ${isActive ? 'is-active' : ''}`}
                style={{ '--dot-color': dotColor }}
                onClick={() => {
                  setActiveNoteIndex(idx);
                  setNoteSummaryOpen(false);
                  setAiResult(null);
                  setAiNotice('');
                  setNotePreviewAtt(null);
                  focusEditor();
                }}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                  }
                }}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (onDeleteNoteAt) {
                      onDeleteNoteAt(idx);
                    } else if (isActive) {
                      onDeleteNote?.();
                    }
                  }
                }}
                aria-label={fallbackLabel}
                title={pillLabel}
              >
                <span className="note-switcher-dot" />
                {isActive && <span className="note-switcher-label">{pillLabel}</span>}
              </button>
            );
          })}
          <button
            type="button"
            className="note-canvas-tool note-canvas-add"
            onClick={() => {
              onAddNote();
              setTimeout(() => titleInputRef.current?.focus(), 45);
            }}
            title={t('notes.newNote')}
            aria-label={t('notes.newNote')}
          >
            <Plus size={12.5} />
          </button>
        </div>

        <div className="note-canvas-tools">
          {showSummarizePill && !notePreviewAtt && (
            <>
              {noteSummaryOpen && aiResult?.formattedText && !aiLoading && (
                <button
                  type="button"
                  className="note-summarize-pill is-accent"
                  onClick={applyAiResultToNote}
                >
                  <Check size={11} />
                  <span>{t('notes.applyToNote')}</span>
                </button>
              )}
              <button
                type="button"
                className={`note-summarize-pill ${noteSummaryOpen ? 'is-active' : ''}`}
                onClick={() => {
                  if (noteSummaryOpen) {
                    setNoteSummaryOpen(false);
                    setAiNotice('');
                  } else {
                    runAiTransform(aiMode);
                  }
                }}
                aria-pressed={noteSummaryOpen}
              >
                {noteSummaryOpen ? (
                  <>
                    <RotateCcw size={11} />
                    <span>{t('notes.original')}</span>
                  </>
                ) : (
                  <>
                    <List size={11} />
                    <span>{t('notes.summarize')}</span>
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            className="note-canvas-tool"
            onClick={() => {
              if (suppressHoverCollapseUntilRef) {
                suppressHoverCollapseUntilRef.current = Date.now() + 15000;
              }
              noteImageInputRef.current?.click();
            }}
            title={t('notes.attachImage')}
            aria-label={t('notes.attachImage')}
          >
            <ImageIcon size={13} />
          </button>
          <button
            type="button"
            className="note-canvas-tool"
            onClick={() => {
              if (suppressHoverCollapseUntilRef) {
                suppressHoverCollapseUntilRef.current = Date.now() + 15000;
              }
              noteFileInputRef.current?.click();
            }}
            title={t('notes.attachFile')}
            aria-label={t('notes.attachFile')}
          >
            <Paperclip size={13} />
          </button>

          <button
            type="button"
            className={`note-canvas-tool note-tool-reveal ${hasText ? 'is-visible' : ''} ${noteCopied ? 'is-confirmed' : ''}`}
            onClick={copyCurrentContent}
            title={t('notes.copy')}
            aria-label={t('notes.copy')}
            tabIndex={hasText ? 0 : -1}
          >
            {noteCopied ? <Check size={12.5} /> : <Copy size={12} />}
          </button>

          {showDeleteButton && (
            <button
              type="button"
              className="note-canvas-tool is-danger"
              onClick={onDeleteNote}
              title={t('common.delete')}
              aria-label={t('notes.deleteNote')}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Borderless Canvas Surface */}
      <div className="note-canvas-surface" key={activeNote?.id || 'default'}>
        {notePreviewAtt ? (
          <div className="note-glass-lightbox">
            <img
              src={notePreviewAtt.thumb}
              alt={notePreviewAtt.name}
              className="note-lightbox-img"
            />
            <div className="note-lightbox-bar">
              <span className="note-lightbox-name">{notePreviewAtt.name}</span>
              <div className="note-lightbox-btns">
                <button
                  type="button"
                  className="note-canvas-tool"
                  onClick={() => onCopyAttachment(notePreviewAtt)}
                  title={t('clips.copyImage')}
                  aria-label={t('clips.copyImage')}
                >
                  {noteAttCopiedId === notePreviewAtt.id ? <Check size={12} /> : <Copy size={12} />}
                </button>
                <button
                  type="button"
                  className="note-canvas-tool"
                  onClick={() => window.twocode?.openNoteAttachment?.({
                    path: notePreviewAtt.path || '',
                    thumb: notePreviewAtt.thumb || '',
                  })}
                  title={t('notes.openExternal')}
                  aria-label={t('notes.openExternal')}
                >
                  <ExternalLink size={12} />
                </button>
                <button
                  type="button"
                  className="note-canvas-tool"
                  onClick={() => setNotePreviewAtt(null)}
                  title={t('common.close')}
                  aria-label={t('clips.closePreview')}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          </div>
        ) : noteSummaryOpen ? (
          <div className="note-canvas-summary-wrap">
            <div className="note-ai-modes" role="tablist" aria-label={t('notes.summarize')}>
              {[
                { id: 'summary', label: t('notes.modeSummary') },
                { id: 'polish', label: t('notes.modeRewrite') },
                { id: 'actions', label: t('notes.modeTasks') },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={aiMode === m.id}
                  className={`note-ai-mode-btn ${aiMode === m.id ? 'is-active' : ''}`}
                  onClick={() => runAiTransform(m.id)}
                  disabled={aiLoading && aiMode === m.id}
                >
                  {m.label}
                </button>
              ))}
              {aiResult?.provider && !aiLoading && (
                <span className="note-ai-provider">{aiResult.provider}</span>
              )}
            </div>

            <div className="note-canvas-summary">
              {aiLoading ? (
                <div className="note-ai-skeleton" aria-busy="true">
                  <span className="note-skeleton-line is-title" />
                  <span className="note-skeleton-line" />
                  <span className="note-skeleton-line is-short" />
                </div>
              ) : aiResult ? (
                aiMode === 'polish' ? (
                  <div className="note-ai-polish">
                    {aiResult.headline && (
                      <div className="note-ai-headline">{aiResult.headline}</div>
                    )}
                    <div className="note-ai-prose">
                      {aiResult.formattedText
                        .split(/\n+/)
                        .slice(aiResult.headline ? 1 : 0)
                        .map((line, i) => (
                          <p key={`p-${i}`} className="note-ai-prose-line">
                            <NotificationText text={line} />
                          </p>
                        ))}
                    </div>
                  </div>
                ) : (
                  <div className="note-ai-structured">
                    {aiResult.headline && (
                      <div className="note-ai-headline">{aiResult.headline}</div>
                    )}
                    {aiResult.bullets.map((line, i) => (
                      <div
                        key={`${activeNote?.id}-ai-${aiMode}-${i}`}
                        className="note-summary-item"
                        style={{ '--stagger': `${i * 45}ms` }}
                      >
                        <span className="note-summary-marker" />
                        <span className="note-summary-copy">
                          <NotificationText text={line} />
                        </span>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <>
                  {aiNotice && <div className="note-ai-notice">{aiNotice}</div>}
                  {summaryLines.length > 0 ? (
                    summaryLines.map((line, i) => (
                      <div
                        key={`${activeNote?.id}-sum-${i}`}
                        className="note-summary-item"
                        style={{ '--stagger': `${i * 45}ms` }}
                      >
                        <span className="note-summary-marker" />
                        <span className="note-summary-copy">
                          <NotificationText text={line} />
                        </span>
                      </div>
                    ))
                  ) : (
                    <span className="note-glass-empty">{t('notes.noTextToSummarize')}</span>
                  )}
                </>
              )}
              {renderAttachmentsStrip()}
            </div>
          </div>
        ) : (
          <div
            ref={editorScrollRef}
            className={`note-canvas-editor ${scrollEdges.top ? 'has-scroll-top' : ''} ${scrollEdges.bottom ? 'has-scroll-bottom' : ''}`}
            onScroll={syncScrollEdges}
          >
            <input
              ref={titleInputRef}
              type="text"
              className="note-canvas-title"
              placeholder={t('notes.titlePlaceholder')}
              value={title}
              onPaste={handleTitlePaste}
              onChange={(e) => commitNoteText(e.target.value, body)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  noteTextareaRef?.current?.focus();
                }
              }}
              aria-label={t('notes.titlePlaceholder')}
            />
            <textarea
              ref={noteTextareaRef}
              className="note-canvas-body"
              placeholder={t('notes.bodyPlaceholder')}
              value={body}
              onPaste={handleBodyPaste}
              onChange={(e) => commitNoteText(title, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !body && title) {
                  e.preventDefault();
                  titleInputRef.current?.focus();
                  const end = title.length;
                  requestAnimationFrame(() => {
                    titleInputRef.current?.setSelectionRange?.(end, end);
                  });
                }
              }}
              aria-label={t('notes.contentAria')}
            />
            {renderAttachmentsStrip()}
          </div>
        )}
      </div>
    </div>
  );
}
