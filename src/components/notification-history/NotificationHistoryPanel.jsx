import React from 'react';
import { Bell, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { historyCardMotion } from '../../notifications/historyMotion.mjs';
import { useHistoryPreview } from './useHistoryPreview';
import './notification-history.css';

export default function NotificationHistoryPanel({
  panelRef,
  items = [],
  unreadCount = 0,
  langCode = 'tr',
  t,
  resolveBrand,
  resolvePresentation,
  formatTime,
  renderAvatar,
  renderText,
  onOpenNotification,
  onDeleteNotification,
  onClearAll,
  onClose,
}) {
  const { detail, enter, hide, scroll } = useHistoryPreview();
  const reduced = useReducedMotion();
  const [clearing, setClearing] = React.useState(false);
  const newest = items[0];
  const panelStyle = (() => {
    if (!newest) {
      return { '--notif-panel-rgb': '110, 142, 185', '--notif-panel-hex': '#94a3b8' };
    }
    const accent = resolveBrand(newest, newest?.logoAccent);
    return { '--notif-panel-rgb': accent.rgb, '--notif-panel-hex': accent.hex };
  })();

  const isEmpty = items.length === 0;

  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, scale: 0.97, y: -6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduced ? undefined : { opacity: 0, scale: .98, y: -4, pointerEvents: "none", transition: {duration:.15} }}
      transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
      ref={panelRef}
      id="notification-history-panel"
      className={`notification-history-panel ${isEmpty ? 'is-empty' : ''}`}
      aria-label={t('notif.historyAria')}
      style={panelStyle}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="notification-history-header">
        <div className="notification-history-heading">
          <span className="notification-history-icon" aria-hidden="true">
            <Bell size={13} strokeWidth={2.2} />
          </span>
          <strong className="notification-history-title">{t('notif.title')}</strong>
          {!isEmpty && (
            <span className="notif-history-badge">
              {unreadCount > 0 ? t('notif.newCount', { count: unreadCount }) : `${items.length}`}
            </span>
          )}
        </div>

        <div className="notification-history-actions">
          {!isEmpty && (
            <button
              className="notification-history-clear"
              type="button"
              onClick={() => {
                hide();
                setClearing(!reduced);
                onClearAll();
              }}
              title={t('notif.clearAllTitle')}
            >
              {t('common.clear')}
            </button>
          )}
          <button
            className="notification-history-close"
            type="button"
            aria-label={t('common.close')}
            title={t('common.close')}
            onClick={onClose}
          >
            <X size={13} strokeWidth={2.2} />
          </button>
        </div>
      </header>

      <motion.div layoutScroll className="notification-history-list">
        <AnimatePresence mode="popLayout" custom={clearing} onExitComplete={() => setClearing(false)}>
        {!isEmpty ? items.map((item, index) => {
          const accent = resolveBrand(item, item.logoAccent);
          const cardPresentation = resolvePresentation(item, langCode);
          const primaryTitle = String(
            cardPresentation.title || item.title || item.app || t('notif.systemFallback')
          ).trim();
          const rawSub = String(cardPresentation.subtitle || item.body || '').trim();
          const hasBody = Boolean(
            rawSub &&
            rawSub !== primaryTitle &&
            rawSub !== item.app
          );
          const time = formatTime(item.timestamp, langCode);
          const expanded = detail?.id === item.id && detail != null;

          return (
            <motion.div
              {...historyCardMotion(index, reduced)}
              className={`notif-card ${item.isRead ? 'is-read' : 'is-unread'}`}
              key={item.id}
              onMouseEnter={event => enter(event, item.id)}
              onMouseLeave={hide}
              data-expanded={expanded}
              style={{
                '--reader-height': expanded ? detail.height + 'px' : undefined,
                '--notif-accent-rgb': accent.rgb,
                '--notif-accent-hex': accent.hex,
              }}
            >
              <button
                type="button"
                className="notif-card-main"
                aria-expanded={hasBody ? expanded : undefined}
                onKeyDown={scroll}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible")) enter(event, item.id);
                }}
                onBlur={hide}
                onClick={(event) => {
                  event.stopPropagation();
                  hide();
                  onOpenNotification?.(item);
                }}
                aria-label={t('notif.openAppNotifAria', { app: item.app || t('notif.appFallback') })}
              >
                <div className="notif-card-avatar">
                  {renderAvatar(item, accent, cardPresentation)}
                </div>

                <div className="notif-card-content">
                  <div className="notif-card-top-row">
                    <span className="notif-card-title">
                      {renderText(primaryTitle)}
                    </span>
                    <span className="notif-card-time">{time}</span>
                  </div>
                  {hasBody && (
                    <div className="notif-card-message-row">
                      <span className="notif-card-body">
                        {renderText(rawSub)}
                      </span>
                    </div>
                  )}
                </div>
              </button>

              <button
                type="button"
                className="notif-card-delete"
                aria-label={t('notif.deleteNotifAria')}
                title={t('notif.deleteNotifAria')}
                onClick={(event) => {
                  event.stopPropagation();
                  hide();
                  onDeleteNotification?.(item.id);
                }}
              >
                <Trash2 size={12} strokeWidth={2} />
              </button>
            </motion.div>
          );
        }) : (
          <motion.div key="empty" className="notification-history-empty" role="status"
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, transition: {duration:.1} }}
            transition={{ duration: .2, delay: clearing ? .2 : .08 }}
          >
            <div className="notification-empty-icon" aria-hidden="true">
              <Bell size={18} strokeWidth={2} />
            </div>
            <strong className="notification-empty-title">{t('notif.emptyTitle')}</strong>
            <span className="notification-empty-desc">{t('notif.emptyDesc')}</span>
          </motion.div>
        )}
        </AnimatePresence>
      </motion.div>
    </motion.section>
  );
}
