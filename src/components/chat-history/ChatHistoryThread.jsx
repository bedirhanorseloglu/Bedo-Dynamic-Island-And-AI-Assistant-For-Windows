import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, Check, Copy, Mic, Scan, Trash2 } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark';
import RoboMarkdown from '../../RoboMarkdown';
import { formatMessageTime } from '../../chat/chatHistoryModel.mjs';
import ChatHistoryComposer from './ChatHistoryComposer';

const EASE_APPLE = [0.22, 1, 0.36, 1];
const SPRING_POP = { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 };

export default function ChatHistoryThread({
  langCode = 'tr',
  locale = 'tr-TR',
  resolvedRobo,
  session = null,
  messages = [],
  scrollRef,
  chatSending = false,
  pendingUserText = '',
  streamingReply = '',
  researchState = null,
  copiedChatId = null,
  expandedChatIds = {},
  composerValue = '',
  chatSendError = '',
  availableProviders = [],
  effectiveProviderLabel = 'Gemini',
  onCycleProvider,
  onComposerChange,
  onSend,
  onCaptureScreen,
  onCopyEntry,
  onDeleteEntry,
  onToggleExpand,
}) {
  const isTr = langCode === 'tr';
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollRef?.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;
    setShowScrollBottom(false);
  }, [session?.id, scrollRef]);

  const scrollToBottom = () => {
    const el = scrollRef?.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  const titleText =
    session?.title || pendingUserText || (isTr ? 'Yeni Sohbet' : 'New Chat');
  const countLabel = session?.messageCount
    ? `${session.messageCount} ${isTr ? 'mesaj' : session.messageCount === 1 ? 'message' : 'messages'}`
    : '';

  return (
    <motion.div
      className="ch-thread"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: EASE_APPLE }}
    >
      {/* Frosted Sticky Thread Header */}
      <header className="ch-thread-head">
        <div className="ch-thread-head-copy">
          <h3 className="ch-thread-title">{titleText}</h3>
          {countLabel && <span className="ch-thread-meta-pill">{countLabel}</span>}
        </div>

      </header>

      {/* Scrollable Message Stream */}
      <div
        ref={scrollRef}
        className="ch-thread-scroll"
        onScroll={handleScroll}
      >
        <div className="ch-messages">
          {messages.map((entry) => {
            const isLongReply = (entry.assistantText || '').length > 620;
            const isExpanded = Boolean(expandedChatIds[entry.id]);
            const displayReply =
              isLongReply && !isExpanded
                ? `${entry.assistantText.slice(0, 620).trimEnd()}…`
                : entry.assistantText;
            const timeLabel = formatMessageTime(entry.timestamp, locale);
            const isCopied = copiedChatId === entry.id;

            return (
              <motion.div
                key={entry.id}
                className="ch-exchange"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE_APPLE }}
              >
                {entry.userText && (
                  <div className="ch-msg-row is-user">
                    <div className="ch-bubble is-user">
                      <p>{entry.userText}</p>
                      <div className="ch-bubble-meta">
                        {entry.source === 'voice' && <Mic size={10} />}
                        {entry.source === 'vision' && <Scan size={10} />}
                        <span>{timeLabel}</span>
                      </div>
                    </div>
                  </div>
                )}

                {entry.assistantText ? (
                  <div className="ch-msg-row is-assistant">
                    <div className="ch-assistant-avatar" aria-hidden="true">
                      <BedoLogoMark size={20} appearance={resolvedRobo} />
                    </div>

                    <div className="ch-bubble is-assistant">
                      <div className="ch-reply-body">
                        <RoboMarkdown content={displayReply} />
                        {isLongReply && (
                          <button
                            type="button"
                            className="ch-expand-btn"
                            onClick={() => onToggleExpand?.(entry.id)}
                          >
                            {isExpanded
                              ? (isTr ? 'Daha az göster' : 'Show less')
                              : (isTr ? 'Devamını gör' : 'Show more')}
                          </button>
                        )}
                      </div>

                      <div className="ch-bubble-footer">
                        <span className="ch-meta-label">
                          {entry.provider || 'Bedo'} <time>{timeLabel}</time>
                        </span>

                        <div className="ch-hover-actions">
                          <button
                            type="button"
                            className={`ch-mini-btn ${isCopied ? 'is-copied' : ''}`}
                            onClick={() => onCopyEntry?.(entry)}
                            title={isCopied ? (isTr ? 'Kopyalandı' : 'Copied') : (isTr ? 'Kopyala' : 'Copy')}
                            aria-label={isTr ? 'Kopyala' : 'Copy'}
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              {isCopied ? (
                                <motion.span
                                  key="check"
                                  className="ch-mini-icon-wrap"
                                  initial={{ scale: 0.6, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.6, opacity: 0 }}
                                  transition={{ duration: 0.14 }}
                                >
                                  <Check size={12} strokeWidth={2.4} />
                                </motion.span>
                              ) : (
                                <motion.span
                                  key="copy"
                                  className="ch-mini-icon-wrap"
                                  initial={{ scale: 0.8, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.8, opacity: 0 }}
                                  transition={{ duration: 0.14 }}
                                >
                                  <Copy size={12} strokeWidth={1.9} />
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </button>

                          <button
                            type="button"
                            className="ch-mini-btn is-danger"
                            onClick={() => onDeleteEntry?.(entry.id)}
                            title={isTr ? 'Sil' : 'Delete'}
                            aria-label={isTr ? 'Sil' : 'Delete'}
                          >
                            <Trash2 size={12} strokeWidth={1.9} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </motion.div>
            );
          })}

          {/* Live Streaming / Thinking State */}
          {chatSending && (
            <motion.div
              className="ch-exchange is-live-stream"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: EASE_APPLE }}
            >
              {pendingUserText && (
                <div className="ch-msg-row is-user">
                  <div className="ch-bubble is-user">
                    <p>{pendingUserText}</p>
                  </div>
                </div>
              )}

              <div className="ch-msg-row is-assistant">
                <div className="ch-assistant-avatar is-thinking" aria-hidden="true">
                  <BedoLogoMark size={20} appearance={resolvedRobo} />
                </div>

                {streamingReply ? (
                  <div className="ch-bubble is-assistant is-streaming">
                    {Array.isArray(researchState?.domains) && researchState.domains.length > 0 && (
                      <div className="ch-inline-trail">
                        <span className="ch-trail-ring" aria-hidden="true" />
                        <span className="ch-trail-domains">
                          {researchState.domains.slice(0, 3).join('  ')}
                          {(researchState.totalSources || 0) > 3
                            ? ` +${researchState.totalSources - 3}`
                            : ''}
                        </span>
                      </div>
                    )}
                    <div className="ch-reply-body">
                      <RoboMarkdown content={streamingReply} />
                    </div>
                  </div>
                ) : researchState && researchState.phase ? (
                  <div className={`ch-research-whisper is-${researchState.phase}`}>
                    <div className="ch-whisper-row">
                      <span className="ch-orbital-spinner" aria-hidden="true" />
                      <span className="ch-shimmer-text">
                        {researchState.phase === 'planning'
                          ? (isTr ? 'Düşünüyor' : 'Thinking')
                          : researchState.phase === 'searching'
                            ? (isTr ? 'Web taranıyor' : 'Searching web')
                            : researchState.phase === 'reading'
                              ? (isTr
                                  ? `Kaynaklar okunuyor${researchState.readableTotal ? `  ${researchState.readCount || 0}/${researchState.readableTotal}` : ''}`
                                  : `Reading sources${researchState.readableTotal ? `  ${researchState.readCount || 0}/${researchState.readableTotal}` : ''}`)
                              : (isTr
                                  ? `${researchState.totalSources && researchState.totalSources > 1 ? `${researchState.totalSources} kaynaktan ` : ''}yanıt yazılıyor`
                                  : 'Writing response')}
                      </span>
                      {researchState.phase === 'searching' && researchState.queries?.[0] && (
                        <span className="ch-whisper-sub">{researchState.queries[0]}</span>
                      )}
                    </div>
                    {Array.isArray(researchState.domains) && researchState.domains.length > 0 && (
                      <div className="ch-whisper-domains">
                        {researchState.domains.slice(0, 4).map((dom, idx) => (
                          <span
                            key={dom}
                            className="ch-domain-chip"
                            style={{ animationDelay: `${idx * 55}ms` }}
                          >
                            {dom}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className="ch-bubble is-assistant is-thinking-pill"
                    aria-label={isTr ? 'Düşünüyor' : 'Thinking'}
                  >
                    <div className="ch-thinking-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Floating Scroll-to-Bottom Pill */}
      <AnimatePresence>
        {showScrollBottom && (
          <motion.button
            type="button"
            className="ch-scroll-bottom-btn"
            initial={{ opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.9 }}
            transition={SPRING_POP}
            onClick={scrollToBottom}
            aria-label={isTr ? 'En alta in' : 'Scroll to bottom'}
          >
            <ArrowDown size={14} strokeWidth={2.2} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Docked Composer */}
      <div className="ch-thread-dock">
        <ChatHistoryComposer
          variant="docked"
          langCode={langCode}
          value={composerValue}
          disabled={chatSending}
          error={chatSendError}
          availableProviders={availableProviders}
          effectiveProviderLabel={effectiveProviderLabel}
          onCycleProvider={onCycleProvider}
          onChange={onComposerChange}
          onSend={onSend}
          onCaptureScreen={onCaptureScreen}
        />
      </div>
    </motion.div>
  );
}
