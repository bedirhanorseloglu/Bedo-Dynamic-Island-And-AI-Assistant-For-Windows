import React, { useRef } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { toastExitMotion } from '../../notifications/toastMotion.mjs';
import { X } from 'lucide-react';
import {
  STACK_CARD_GAP,
  STACK_CARD_HEIGHT,
  STACK_FOOTER_HEIGHT,
} from '../../notifications/notificationStackState.mjs';
import './notification-stack.css';

const STACK_SPRING = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
};

function DepthCard({
  item,
  trailingIndex,
  primaryHeight,
  reduced,
  langCode,
  t,
  resolveBrand,
  resolvePresentation,
  renderAvatar,
  renderText,
  onOpenNotification,
  onDismissNotification,
}) {
  const didDragRef = useRef(false);
  const accent = resolveBrand(item, item?.logoAccent);
  const presentation = resolvePresentation(item, langCode);
  const title = String(presentation.title || item.title || item.app || '').trim();
  const rawSub = String(presentation.subtitle || item.body || '').trim();
  const hasSub = Boolean(rawSub && rawSub !== title && rawSub !== presentation.app);

  const present = useIsPresent();
  const y = primaryHeight + 8 + trailingIndex * (STACK_CARD_HEIGHT + STACK_CARD_GAP);

  return (
    <motion.div
      layout={false}
      className="notif-depth-card is-expanded"
      style={{
        '--card-accent-rgb': accent?.rgb || '110, 142, 185',
        '--card-accent-hex': accent?.hex || '#94a3b8',
        pointerEvents: present ? undefined : "none",
        zIndex: 3 - trailingIndex,
      }}
      role="button"
      inert={!present}
      tabIndex={present ? 0 : -1}
      aria-label={t('notif.openAppNotifAria', { app: item.app || t('notif.appFallback') })}
      initial={{ opacity: 0, y: reduced ? y : y - 6 }}
      animate={{ opacity: 1, x: 0, y, scale: 1 }}
      variants={{ leave: removedId => toastExitMotion(removedId === item.id, reduced) }}
      exit="leave"
      transition={reduced ? { duration: 0.08 } : STACK_SPRING}
      drag="x"
      dragElastic={0.28}
      dragSnapToOrigin
      onDragStart={() => {
        didDragRef.current = true;
      }}
      onDragEnd={(_event, info) => {
        const shouldDismiss =
          Math.abs(info.offset.x) > 72 || Math.abs(info.velocity.x) > 340;
        if (shouldDismiss) {
          onDismissNotification?.(item.id);
        }
        setTimeout(() => {
          didDragRef.current = false;
        }, 60);
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (didDragRef.current) return;
        onOpenNotification?.(item);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          onOpenNotification?.(item);
        }
      }}
    >
      <div className="notif-depth-card-inner">
        <div className="notif-depth-avatar">
          {renderAvatar(item, accent, presentation)}
        </div>
        <div className="notif-depth-copy">
          <div className="notif-depth-title">{renderText(title)}</div>
          {hasSub && <div className="notif-depth-sub">{renderText(rawSub)}</div>}
        </div>
      </div>

      <button
        type="button"
        className="notif-dismiss-orb"
        aria-label={t('notif.dismissAria')}
        title={t('notif.dismissAria')}
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onDismissNotification?.(item.id);
        }}
      >
        <X size={12} strokeWidth={2.4} />
      </button>
    </motion.div>
  );
}

export default function NotifDepthStack({
  visible = false,
  items = [],
  dismissedId = null,
  primaryWidth = 396,
  primaryHeight = 60,
  islandScale = 1,
  islandStyle = 'Attached',
  isExpandedStack = false,
  langCode = 'tr',
  t,
  resolveBrand,
  resolvePresentation,
  renderAvatar,
  renderText,
  onHoverChange,
  onOpenNotification,
  onDismissNotification,
  onOpenHistory,
}) {
  const reduced = useReducedMotion();
  if (!visible) return null;

  const trailingItems = isExpandedStack && items.length > 1 ? items.slice(1, 3) : [];
  const overflowCount = Math.max(0, items.length - 3);
  const isFloating = islandStyle === 'Floating';
  const hasTrailing = trailingItems.length > 0;

  const expandedSpanHeight =
    primaryHeight +
    8 +
    trailingItems.length * (STACK_CARD_HEIGHT + STACK_CARD_GAP) +
    (overflowCount > 0 ? STACK_FOOTER_HEIGHT + 8 : 0);
  const bridgeHeight = expandedSpanHeight + 4;

  return (
    <div
      className={`notif-depth-stack-stage ${isFloating ? 'is-floating' : 'is-attached'}`}
      style={{
        width: `${primaryWidth}px`,
        '--island-scale': islandScale,
      }}
      onMouseEnter={() => {
        if (hasTrailing) onHoverChange?.(true);
      }}
      onMouseLeave={() => {
        if (hasTrailing) onHoverChange?.(false);
      }}
    >
      <div className="notif-depth-stack-wrap">
        {hasTrailing && (
          <div
            className="notif-depth-hover-bridge"
            style={{ height: `${bridgeHeight}px` }}
            aria-hidden="true"
          />
        )}

        <AnimatePresence custom={dismissedId}>
          {trailingItems.map((item, idx) => (
            <DepthCard
              key={item.id || `depth-${idx}`}
              item={item}
              trailingIndex={idx}
              reduced={reduced}
              primaryHeight={primaryHeight}
              langCode={langCode}
              t={t}
              resolveBrand={resolveBrand}
              resolvePresentation={resolvePresentation}
              renderAvatar={renderAvatar}
              renderText={renderText}
              onOpenNotification={onOpenNotification}
              onDismissNotification={onDismissNotification}
            />
          ))}

          {overflowCount > 0 && isExpandedStack && (
            <motion.div
              key="notif-stack-overflow"
              className="notif-depth-overflow-wrap"
              initial={{ opacity: 0, y: primaryHeight + 2 * (STACK_CARD_HEIGHT + STACK_CARD_GAP) - 4 }}
              animate={{ opacity: 1, y: primaryHeight + 8 + 2 * (STACK_CARD_HEIGHT + STACK_CARD_GAP) }}
              exit={{ opacity: 0, y: primaryHeight + 2 * (STACK_CARD_HEIGHT + STACK_CARD_GAP) - 4 }}
              transition={reduced ? { duration: 0 } : STACK_SPRING}
              style={{ zIndex: 4 }}
            >
              <button
                type="button"
                className="notif-depth-overflow-pill"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenHistory?.();
                }}
              >
                {t('notif.moreInStack', { count: overflowCount })}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
