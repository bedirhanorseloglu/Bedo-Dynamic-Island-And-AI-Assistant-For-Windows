import React, { useRef } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import './notification-stack.css';
import './curtain-motion.css';
import { curtainMotion } from '../../notifications/curtainMotion.mjs';

const DECK_SPRING = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
};

const DECK_CARD_HEIGHT = 50;
const DECK_CARD_STRIDE = 56; // 50px card + 6px gap
function DeckCard({
  item,
  index,
  totalCount,
  trailingItems,
  stayMs,
  isPaused,
  isDeckPresent,
  langCode,
  t,
  resolveBrand,
  resolvePresentation,
  renderAvatar,
  renderMiniIcon,
  renderText,
  onOpenNotification,
  onDismissNotification,
  onCycleStack,
}) {
  const reduced = useReducedMotion();
  const didDragRef = useRef(false);
  const isFront = index === 0;
  const accent = resolveBrand(item, item?.logoAccent);
  const presentation = resolvePresentation(item, langCode);
  const title = String(presentation.title || item.title || item.app || '').trim();
  const rawSub = String(presentation.subtitle || item.body || '').trim();
  const hasSub = Boolean(rawSub && rawSub !== title && rawSub !== presentation.app);

  const restingPoses = [
    { y: 0, scale: 1, opacity: 1, filter: 'brightness(1)', zIndex: 30 },
    { y: 11, scale: 0.945, opacity: 0.88, filter: 'brightness(0.74)', zIndex: 20 },
    { y: 20, scale: 0.89, opacity: 0.64, filter: 'brightness(0.56)', zIndex: 10 },
  ];

  const targetPose = isPaused
    ? {
        y: index * DECK_CARD_STRIDE,
        scale: 1,
        opacity: 1,
        filter: 'brightness(1)',
        zIndex: 30 - index * 10,
      }
    : restingPoses[index] || restingPoses[2];

  const canDrag = isDeckPresent && (isFront || isPaused);

  return (
    <motion.div
      layout={false}
      className={`expanded-notif-card ${isFront ? 'is-front' : 'is-behind'} ${isPaused ? 'is-paused' : ''} is-depth-${index}`}
      style={{
        '--curtain-accent-rgb': accent?.rgb || '110, 142, 185',
        '--curtain-accent-hex': accent?.hex || '#94a3b8',
        '--notif-stay-ms': `${stayMs}ms`,
        zIndex: targetPose.zIndex,
      }}
      role="button"
      tabIndex={isFront || isPaused ? 0 : -1}
      aria-label={t('notif.openAppNotifAria', { app: item.app || t('notif.appFallback') })}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 0, scale: 0.97 }}
      animate={{
        opacity: targetPose.opacity,
        y: targetPose.y,
        scale: targetPose.scale,
        filter: targetPose.filter,
      }}
      exit={reduced ? { opacity: 0 } : {
        opacity: 0, x: 22, scale: .98, transition: { duration: .16, ease: 'easeOut' },
      }}
      transition={reduced
        ? { duration: 0, opacity: { duration: 0.1 } }
        : { ...DECK_SPRING, opacity: { duration: 0.14 } }}
      drag={canDrag ? 'x' : false}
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
      onMouseDown={(event) => event.preventDefault()}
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
      <div className="expanded-notif-card-content">
        <div className="expanded-notif-curtain-avatar">
          {renderAvatar(item, accent, presentation)}
        </div>

        <div className="expanded-notif-curtain-copy">
          <div className="expanded-notif-curtain-title-row">
            <span className="expanded-notif-curtain-title">{renderText(title)}</span>
          </div>
          {hasSub && (
            <div className="expanded-notif-curtain-sub">{renderText(rawSub)}</div>
          )}
        </div>

        <div className="notif-front-controls">
          {isFront && totalCount > 1 && (
            <button
              type="button"
              className="notif-trailing-peek-pill"
              title={t('notif.stackCycleTitle')}
              aria-label={t('notif.stackCycleTitle')}
              onPointerDown={(event) => event.stopPropagation()}
              onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onCycleStack?.(1);
              }}
            >
              {renderMiniIcon && trailingItems.length > 0 && (
                <span className="notif-mini-icon-cluster" aria-hidden="true">
                  {trailingItems.map((trailItem, tIdx) => {
                    const trailAccent = resolveBrand(trailItem, trailItem?.logoAccent);
                    return (
                      <span
                        key={trailItem.id || `mini-${tIdx}`}
                        className="notif-mini-app-icon"
                        style={{ zIndex: trailingItems.length - tIdx }}
                      >
                        {renderMiniIcon(trailItem, trailAccent)}
                      </span>
                    );
                  })}
                </span>
              )}
              <span key={totalCount} className="notif-peek-count">+{totalCount - 1}</span>
            </button>
          )}

          {(isFront || isPaused) && (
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
          )}
        </div>
      </div>

      {isFront && (
        <motion.div
          className="expanded-notif-countdown-track"
          aria-hidden="true"
          animate={
            isDeckPresent
              ? { opacity: 1, transition: { duration: 0.16, delay: 0.14 } }
              : { opacity: 0, transition: { duration: 0.08, ease: 'easeOut' } }
          }
        >
          <div
            key={item.id || title}
            className="expanded-notif-countdown-bar"
          />
        </motion.div>
      )}
    </motion.div>
  );
}

function DeckInner({
  visibleCards,
  itemsCount,
  trailingItems,
  overflowCount,
  stayMs,
  isPaused,
  langCode,
  t,
  resolveBrand,
  resolvePresentation,
  renderAvatar,
  renderMiniIcon,
  renderText,
  onOpenNotification,
  onDismissNotification,
  onCycleStack,
  onOpenHistory,
}) {
  const isDeckPresent = useIsPresent();
  const reduced = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {visibleCards.map((item, idx) => (
        <DeckCard
          key={item.id || `deck-${idx}`}
          item={item}
          index={idx}
          totalCount={itemsCount}
          trailingItems={trailingItems}
          stayMs={stayMs}
          isPaused={isPaused}
          isDeckPresent={isDeckPresent}
          langCode={langCode}
          t={t}
          resolveBrand={resolveBrand}
          resolvePresentation={resolvePresentation}
          renderAvatar={renderAvatar}
          renderMiniIcon={renderMiniIcon}
          renderText={renderText}
          onOpenNotification={onOpenNotification}
          onDismissNotification={onDismissNotification}
          onCycleStack={onCycleStack}
        />
      ))}

      {overflowCount > 0 && isPaused && isDeckPresent && (
        <motion.div
          key="expanded-deck-overflow"
          className="expanded-notif-overflow-wrap"
          initial={{ opacity: 0, y: visibleCards.length * DECK_CARD_STRIDE - (reduced ? 0 : 8) }}
          animate={{ opacity: 1, y: visibleCards.length * DECK_CARD_STRIDE }}
          exit={{ opacity: 0, y: visibleCards.length * DECK_CARD_STRIDE - (reduced ? 0 : 8) }}
          transition={reduced ? { duration: .1 } : DECK_SPRING}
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
  );
}

export default function ExpandedNotifCurtain({
  visible = false,
  items = [],
  stayMs = 5000,
  isPaused = false,
  langCode = 'tr',
  t,
  resolveBrand,
  resolvePresentation,
  renderAvatar,
  renderMiniIcon,
  renderText,
  onHoverChange,
  onOpenNotification,
  onDismissNotification,
  onCycleStack,
  onOpenHistory,
}) {
  const reduced = useReducedMotion();
  const hasContent = visible && items.length > 0;
  const visibleCards = hasContent ? items.slice(0, 3) : [];
  const trailingItems = hasContent ? items.slice(1, 3) : [];
  const overflowCount = hasContent ? Math.max(0, items.length - 3) : 0;

  const frontAccent = hasContent ? resolveBrand(visibleCards[0], visibleCards[0]?.logoAccent) : null;
  const deckHeight = hasContent
    ? isPaused
      ? visibleCards.length * DECK_CARD_STRIDE - 6 + (overflowCount > 0 ? 32 : 0)
      : DECK_CARD_HEIGHT + Math.max(0, visibleCards.length - 1) * 11
    : DECK_CARD_HEIGHT;

  return (
    <div
      className={`expanded-notif-curtain-wrap ${hasContent ? "is-open" : "is-leaving"}`}
      inert={!hasContent}
      onMouseEnter={() => {
        if (hasContent) onHoverChange?.(true);
      }}
      onMouseLeave={() => {
        if (hasContent) onHoverChange?.(false);
      }}
      onWheel={(event) => {
        if (!hasContent || items.length <= 1) return;
        event.stopPropagation();
        onCycleStack?.(event.deltaY >= 0 ? 1 : -1);
      }}
    >
      <AnimatePresence mode="wait">
        {hasContent && (
          <motion.div
            key="expanded-deck-active"
            className="expanded-notif-deck"
            style={{
              '--curtain-accent-rgb': frontAccent?.rgb || '110, 142, 185',
            }}
            {...curtainMotion(deckHeight, reduced)}
          >
            <div className="expanded-notif-bedo-tether" aria-hidden="true" />
            <DeckInner
              visibleCards={visibleCards}
              itemsCount={items.length}
              trailingItems={trailingItems}
              overflowCount={overflowCount}
              stayMs={stayMs}
              isPaused={isPaused}
              langCode={langCode}
              t={t}
              resolveBrand={resolveBrand}
              resolvePresentation={resolvePresentation}
              renderAvatar={renderAvatar}
              renderMiniIcon={renderMiniIcon}
              renderText={renderText}
              onOpenNotification={onOpenNotification}
              onDismissNotification={onDismissNotification}
              onCycleStack={onCycleStack}
              onOpenHistory={onOpenHistory}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
