import React, { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
  isExpandedStack,
  primaryHeight,
  isFloating,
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

  const collapsedOffsets = [
    { y: primaryHeight - 44, scale: 0.945, opacity: 0.94, filter: 'brightness(0.76)', zIndex: 2 },
    { y: primaryHeight - 35, scale: 0.89, opacity: 0.74, filter: 'brightness(0.56)', zIndex: 1 },
  ];

  const targetPose = isExpandedStack
    ? {
        y: primaryHeight + 8 + trailingIndex * (STACK_CARD_HEIGHT + STACK_CARD_GAP),
        scale: 1,
        opacity: 1,
        filter: 'brightness(1)',
        zIndex: 3 - trailingIndex,
      }
    : collapsedOffsets[trailingIndex] || collapsedOffsets[1];

  const cardRadius = isExpandedStack
    ? 18
    : isFloating
      ? 20
      : '0 0 22px 22px';

  return (
    <motion.div
      layout={false}
      className={`notif-depth-card ${isExpandedStack ? 'is-expanded' : 'is-collapsed'} is-depth-${trailingIndex + 1}`}
      style={{
        '--card-accent-rgb': accent?.rgb || '110, 142, 185',
        '--card-accent-hex': accent?.hex || '#94a3b8',
        borderRadius: cardRadius,
        zIndex: targetPose.zIndex,
      }}
      role="button"
      tabIndex={isExpandedStack ? 0 : -1}
      aria-label={t('notif.openAppNotifAria', { app: item.app || t('notif.appFallback') })}
      initial={{
        opacity: 0.35,
        y: Math.max(0, primaryHeight - 56),
        scale: 0.985,
        filter: 'brightness(0.92)',
      }}
      animate={{
        opacity: targetPose.opacity,
        y: targetPose.y,
        scale: targetPose.scale,
        filter: targetPose.filter,
      }}
      exit={{
        opacity: 0,
        scale: 0.88,
        y: targetPose.y - 10,
        transition: { duration: 0.18, ease: [0.32, 0, 0.2, 1] },
      }}
      transition={STACK_SPRING}
      drag={isExpandedStack ? 'x' : false}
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

      {isExpandedStack && (
        <button
          type="button"
          className="notif-dismiss-orb"
          aria-label={t('notif.dismissAria')}
          title={t('notif.dismissAria')}
          onClick={(event) => {
            event.stopPropagation();
            onDismissNotification?.(item.id);
          }}
        >
          <X size={12} strokeWidth={2.4} />
        </button>
      )}
    </motion.div>
  );
}

export default function NotifDepthStack({
  visible = false,
  items = [],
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
  if (!visible || items.length <= 1) return null;

  const trailingItems = items.slice(1, 3);
  const overflowCount = Math.max(0, items.length - 3);
  const isFloating = islandStyle === 'Floating';

  const expandedSpanHeight =
    primaryHeight +
    8 +
    trailingItems.length * (STACK_CARD_HEIGHT + STACK_CARD_GAP) +
    (overflowCount > 0 ? STACK_FOOTER_HEIGHT + 8 : 0);
  const collapsedSpanHeight = primaryHeight + (trailingItems.length >= 2 ? 21 : 12);
  const bridgeHeight = (isExpandedStack ? expandedSpanHeight : collapsedSpanHeight) + 12;

  return (
    <div
      className={`notif-depth-stack-stage ${isFloating ? 'is-floating' : 'is-attached'}`}
      style={{
        width: `${primaryWidth}px`,
        '--island-scale': islandScale,
      }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
    >
      <div className="notif-depth-stack-wrap">
        <div
          className="notif-depth-hover-bridge"
          style={{ height: `${bridgeHeight}px` }}
          aria-hidden="true"
        />

        <AnimatePresence initial={false}>
          {trailingItems.map((item, idx) => (
            <DepthCard
              key={item.id || `depth-${idx}`}
              item={item}
              trailingIndex={idx}
              isExpandedStack={isExpandedStack}
              primaryHeight={primaryHeight}
              isFloating={isFloating}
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
              transition={STACK_SPRING}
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
