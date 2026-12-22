import React from 'react';
import { Bell, Trash2, X } from 'lucide-react';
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
  onPreviewEnter,
  onPreviewLeave,
  onListScroll,
}) {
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
    <section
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
              onClick={onClearAll}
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

      <div className="notification-history-list" onScroll={onListScroll}>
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

          return (
            <div
              className={`notif-card ${item.isRead ? 'is-read' : 'is-unread'}`}
              key={item.id}
              style={{
                '--notif-accent-rgb': accent.rgb,
                '--notif-accent-hex': accent.hex,
                '--card-delay': `${Math.min(index * 32, 224)}ms`,
              }}
            >
              <button
                type="button"
                className="notif-card-main"
                onMouseEnter={(event) => onPreviewEnter?.(event, item, primaryTitle, hasBody ? rawSub : '', accent)}
                onMouseLeave={onPreviewLeave}
                onClick={(event) => {
                  event.stopPropagation();
                  onPreviewLeave?.();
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
                    <span className="notif-card-time">{formatTime(item.timestamp, langCode)}</span>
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
                  onPreviewLeave?.();
                  onDeleteNotification?.(item.id);
                }}
              >
                <Trash2 size={12} strokeWidth={2} />
              </button>
            </div>
          );
        }) : (
          <div className="notification-history-empty">
            <div className="notification-empty-icon" aria-hidden="true">
              <Bell size={18} strokeWidth={2} />
            </div>
            <strong className="notification-empty-title">{t('notif.emptyTitle')}</strong>
            <span className="notification-empty-desc">{t('notif.emptyDesc')}</span>
          </div>
        )}
      </div>
    </section>
  );
}
