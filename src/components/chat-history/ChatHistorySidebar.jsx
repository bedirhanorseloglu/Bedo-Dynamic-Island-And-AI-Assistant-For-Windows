import React, { useEffect, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { MessageSquare, Mic, PenSquare, Scan, Search, Trash2, X } from 'lucide-react';
import {
  CHAT_FILTER_OPTIONS,
  formatRelativeSessionTime,
  getFilterLabel,
} from '../../chat/chatHistoryModel.mjs';

const SPRING_PILL = { type: 'spring', stiffness: 480, damping: 36, mass: 0.85 };
const EASE_APPLE = [0.22, 1, 0.36, 1];

export default function ChatHistorySidebar({
  langCode = 'tr',
  locale = 'tr-TR',
  totalSessionCount = 0,
  groupedBuckets = [],
  activeSessionId = null,
  isWelcomeActive = false,
  searchQuery = '',
  activeFilter = 'all',
  confirmClear = false,
  onSearchChange,
  onFilterChange,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  onClearAll,
}) {
  const [deleting, setDeleting] = useState(null);
  useEffect(() => {
    if (deleting == null) return;
    const timeout = setTimeout(() => setDeleting(null), 3500);
    return () => clearTimeout(timeout);
  }, [deleting]);

  const isTr = langCode === 'tr';
  const hasVisibleSessions = groupedBuckets.length > 0;

  return (
    <aside className="ch-sidebar" aria-label={isTr ? 'Sohbet listesi' : 'Chat sessions'}>
      {/* Header row */}
      <div className="ch-sb-header">
        <div className="ch-sb-title-group">
          <span className="ch-sb-heading">{isTr ? 'Sohbetler' : 'Chats'}</span>
          {totalSessionCount > 0 && (
            <span className="ch-sb-count">{totalSessionCount}</span>
          )}
        </div>

        <div className="ch-sb-actions">
          <button
            type="button"
            className={`ch-icon-btn ${isWelcomeActive ? 'is-active' : ''}`}
            onClick={() => { setDeleting(null); onNewChat(); }}
            title={isTr ? 'Yeni sohbet' : 'New chat'}
            aria-label={isTr ? 'Yeni sohbet' : 'New chat'}
          >
            <PenSquare size={14} strokeWidth={2} />{isTr ? 'Yeni' : 'New'}
          </button>
        </div>
      </div>

      <div className="ch-search-box">
        <Search size={14} className="ch-search-icon" aria-hidden="true" />
        <input
          className="ch-search-input"
          placeholder={isTr ? 'Sohbetlerde ara' : 'Search chats'}
          aria-label={isTr ? 'Sohbetlerde ara' : 'Search chats'}
          value={searchQuery}
          onChange={e => { setDeleting(null); onSearchChange(e.target.value); }}
          onKeyDown={e => {
            if (e.key === 'Escape' && searchQuery) {
              e.stopPropagation();
              onSearchChange('');
            }
          }}
        />
        {searchQuery && (
          <button type="button" className="ch-search-clear" onClick={() => onSearchChange('')}
            aria-label={isTr ? 'Aramayı temizle' : 'Clear search'}>
            <X size={12} />
          </button>
        )}
      </div>

      {/* Apple Segmented Source Filter */}
      <LayoutGroup id="ch-source-filter">
        <div className="ch-filter-segmented" role="group" aria-label={isTr ? 'Kaynak filtresi' : 'Source filter'}>
          {CHAT_FILTER_OPTIONS.map((filterId) => {
            const selected = activeFilter === filterId;
            return (
              <button
                key={filterId}
                type="button"
                aria-pressed={selected}
                className={`ch-filter-seg-btn ${selected ? 'is-active' : ''}`}
                onClick={() => { setDeleting(null); onFilterChange(filterId); }}
              >
                {selected && (
                  <motion.span
                    layoutId="ch-filter-pill"
                    className="ch-filter-seg-pill"
                    transition={SPRING_PILL}
                  />
                )}
                <span className="ch-filter-seg-label">{getFilterLabel(filterId, langCode)}</span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Temporal Bucketed Session List */}
      <div className="ch-session-list">
        {!hasVisibleSessions ? (
          <div className="ch-sb-empty">
            <div className="ch-sb-empty-icon" aria-hidden="true">
              <MessageSquare size={16} strokeWidth={1.8} />
            </div>
            <strong>
              {searchQuery || activeFilter !== 'all'
                ? (isTr ? 'Eşleşen sohbet yok' : 'No matching chats')
                : (isTr ? 'Henüz sohbet yok' : 'No chats yet')}
            </strong>
            <span>
              {searchQuery || activeFilter !== 'all'
                ? (isTr ? 'Farklı bir arama veya filtre dene' : 'Try a different search or filter')
                : (isTr ? 'İlk sohbetini buradan ya da Ada’dan başlat' : 'Start your first chat here or from the Island')}
            </span>
          </div>
        ) : (
          <LayoutGroup id="ch-session-rows">
            {groupedBuckets.map((bucket) => (
              <div key={bucket.id} className="ch-bucket">
                <div className="ch-bucket-label">{bucket.label}</div>
                <div className="ch-bucket-items">
                  {bucket.sessions.map((sess) => {
                    const isActive = !isWelcomeActive && activeSessionId === sess.id;
                    const timeStr = formatRelativeSessionTime(sess.lastTs, locale);
                    const hasVoice = sess.sources?.includes('voice');
                    const hasVision = sess.sources?.includes('vision');

                    return (
                      <div
                        key={sess.id}
                        className={`ch-session-item ${isActive ? 'is-active' : ''}`}
                        onBlur={e => {
                          if (!e.currentTarget.contains(e.relatedTarget)) setDeleting(null);
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Escape' && deleting != null) {
                            e.stopPropagation();
                            setDeleting(null);
                          }
                        }}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="ch-active-session-bg"
                            className="ch-session-active-bg"
                            transition={SPRING_PILL}
                          />
                        )}

                        <button type="button" className="ch-session-body" aria-current={isActive || undefined}
                          onClick={() => { setDeleting(null); onSelectSession(sess.id); }}>
                          <div className="ch-session-top">
                            <span className="ch-session-title">{sess.title}</span>
                            {timeStr && <span className="ch-session-time">{timeStr}</span>}
                          </div>

                          <div className="ch-session-sub">
                            <span className="ch-session-preview">
                              {sess.preview || (isTr ? 'Sohbet kaydı' : 'Conversation')}
                            </span>
                            {(hasVoice || hasVision) && (
                              <span className="ch-session-badges" aria-hidden="true">
                                {hasVoice && <Mic size={10} />}
                                {hasVision && <Scan size={10} />}
                              </span>
                            )}
                          </div>
                        </button>

                        <button
                          type="button"
                          className={`ch-session-del-btn ${deleting === sess.id ? 'is-confirm' : ''}`}
                          onClick={e => {
                            if (deleting !== sess.id) return setDeleting(sess.id);
                            setDeleting(null);
                            onDeleteSession(e, sess.id);
                          }}
                          title={isTr ? 'Sohbeti sil' : 'Delete chat'}
                          aria-label={deleting === sess.id
                            ? (isTr ? 'Silmeyi onayla' : 'Confirm deletion')
                            : (isTr ? 'Sohbeti sil' : 'Delete chat')}
                        >
                          {deleting === sess.id ? (isTr ? 'Sil' : 'Delete') : <Trash2 size={13} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </LayoutGroup>
        )}
      </div>

      {/* Footer Clear history */}
      {totalSessionCount > 0 && (
        <div className="ch-sb-footer">
          <button
            type="button"
            className={`ch-clear-all-btn ${confirmClear ? 'is-confirm' : ''}`}
            onClick={() => { setDeleting(null); onClearAll(); }}
          >
            <Trash2 size={13} strokeWidth={1.9} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={confirmClear ? 'confirm' : 'idle'}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.14, ease: EASE_APPLE }}
              >
                {confirmClear
                  ? (isTr ? 'Emin misin? Tekrar tıkla' : 'Click again to clear')
                  : (isTr ? 'Geçmişi temizle' : 'Clear history')}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      )}
    </aside>
  );
}
