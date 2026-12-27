import React, { useRef } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { X } from 'lucide-react';
import './notification-stack.css';

const DECK_SPRING = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
};

const DECK_CARD_HEIGHT = 50;
const DECK_CARD_STRIDE = 56; // 50px card + 6px gap
const SEED_WIDTH = 34;
const SEED_HEIGHT = 18;
const BEDO_ORIGIN_Y = -24; // Tucked directly behind Bedo's dome center (.island-topbar z-index: 900)
const CURTAIN_MAX_WIDTH = 520;

const deckVariants = {
  seed: {
    width: SEED_WIDTH,
    height: SEED_HEIGHT,
    y: BEDO_ORIGIN_Y,
    scaleX: 0.82,
    scaleY: 0.68,
    borderRadius: 999,
    opacity: 0,
  },
  open: ({ fullWidth, deckHeight }) => ({
    width: fullWidth,
    height: deckHeight,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    borderRadius: 16,
    opacity: 1,
    transition: {
      // Vertical drop leads slightly so the droplet detaches from Bedo before unfolding wide
      y: { type: 'spring', stiffness: 360, damping: 25, mass: 0.78 },
      scaleY: { type: 'spring', stiffness: 340, damping: 26, mass: 0.8 },
      height: { type: 'spring', stiffness: 320, damping: 27, mass: 0.82 },
      width: { type: 'spring', stiffness: 300, damping: 26, mass: 0.86, delay: 0.02 },
      scaleX: { type: 'spring', stiffness: 300, damping: 25, mass: 0.84, delay: 0.02 },
      borderRadius: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
      opacity: { duration: 0.1, ease: 'easeOut' },
    },
  }),
  exit: {
    width: SEED_WIDTH,
    height: SEED_HEIGHT,
    y: BEDO_ORIGIN_Y,
    scaleX: 0.78,
    scaleY: 0.66,
    borderRadius: 999,
    opacity: [1, 1, 0],
    transition: {
      // Horizontal pinch leads slightly, funneling the banner into a droplet before Bedo absorbs it
      width: { duration: 0.28, ease: [0.38, 0, 0.2, 1] },
      scaleX: { duration: 0.28, ease: [0.38, 0, 0.2, 1] },
      height: { duration: 0.28, ease: [0.38, 0, 0.2, 1] },
      scaleY: { duration: 0.28, ease: [0.38, 0, 0.2, 1] },
      y: { duration: 0.28, delay: 0.04, ease: [0.42, 0, 0.18, 1] },
      borderRadius: { duration: 0.22, ease: [0.32, 0, 0.2, 1] },
      opacity: { duration: 0.32, times: [0, 0.72, 1], ease: 'linear' },
    },
  },
};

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

  const baseTargetPose = isPaused
    ? {
        y: index * DECK_CARD_STRIDE,
        scale: 1,
        opacity: 1,
        filter: 'brightness(1)',
        zIndex: 30 - index * 10,
      }
    : restingPoses[index] || restingPoses[2];

  // When the entire deck closes back into Bedo, fade behind cards immediately so
  // only the single clean front Liquid Glass capsule zips back into the icon.
  const targetPose = !isDeckPresent
    ? isFront
      ? { y: 0, scale: 1, opacity: 1, borderRadius: 999, filter: 'brightness(1)', zIndex: 30 }
      : { y: 0, scale: 0.9, opacity: 0, borderRadius: 16, filter: 'brightness(0.7)', zIndex: baseTargetPose.zIndex }
    : { ...baseTargetPose, borderRadius: 16 };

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
      initial={{
        opacity: 0,
        y: -12,
        scale: 0.96,
        borderRadius: isFront ? 999 : 16,
      }}
      animate={{
        opacity: targetPose.opacity,
        y: targetPose.y,
        scale: targetPose.scale,
        borderRadius: targetPose.borderRadius,
        filter: targetPose.filter,
      }}
      exit={{
        opacity: 0,
        x: 56,
        scale: 0.92,
        transition: { duration: 0.18, ease: [0.32, 0, 0.2, 1] },
      }}
      transition={
        !isDeckPresent
          ? isFront
            ? {
                borderRadius: { duration: 0.2, ease: [0.32, 0, 0.2, 1] },
                y: DECK_SPRING,
                scale: DECK_SPRING,
                opacity: { duration: 0.14, ease: 'easeOut' },
              }
            : { duration: 0.09, ease: 'easeOut' }
          : {
              ...DECK_SPRING,
              borderRadius: { duration: 0.26, ease: [0.22, 1, 0.36, 1] },
            }
      }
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
      <motion.div
        className="expanded-notif-card-content"
        initial={{ opacity: 0, y: -6, scale: 0.92, filter: 'blur(5px)' }}
        animate={
          isDeckPresent
            ? {
                opacity: 1,
                y: 0,
                scale: 1,
                filter: 'blur(0px)',
                transition: { duration: 0.22, delay: 0.1, ease: [0.22, 1, 0.36, 1] },
              }
            : {
                opacity: 0,
                y: -6,
                scale: 0.88,
                filter: 'blur(5px)',
                transition: { duration: 0.09, ease: 'easeIn' },
              }
        }
      >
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
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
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
              <span className="notif-peek-count">+{totalCount - 1}</span>
            </button>
          )}

          {(isFront || isPaused) && (
            <button
              type="button"
              className="notif-dismiss-orb"
              aria-label={t('notif.dismissAria')}
              title={t('notif.dismissAria')}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.stopPropagation();
                onDismissNotification?.(item.id);
              }}
            >
              <X size={12} strokeWidth={2.4} />
            </button>
          )}
        </div>
      </motion.div>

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
          initial={{ opacity: 0, y: visibleCards.length * DECK_CARD_STRIDE - 8 }}
          animate={{ opacity: 1, y: visibleCards.length * DECK_CARD_STRIDE }}
          exit={{ opacity: 0, y: visibleCards.length * DECK_CARD_STRIDE - 8 }}
          transition={DECK_SPRING}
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
  const wrapRef = useRef(null);
  const hasContent = visible && items.length > 0;
  const visibleCards = hasContent ? items.slice(0, 3) : [];
  const trailingItems = hasContent ? items.slice(1, 3) : [];
  const overflowCount = hasContent ? Math.max(0, items.length - 3) : 0;

  const frontAccent = hasContent ? resolveBrand(visibleCards[0], visibleCards[0]?.logoAccent) : null;
  const fullWidth = Math.min(CURTAIN_MAX_WIDTH, Math.max(320, (wrapRef.current?.clientWidth || 600) - 24));
  const deckHeight = hasContent
    ? isPaused
      ? visibleCards.length * DECK_CARD_STRIDE - 6 + (overflowCount > 0 ? 32 : 0)
      : DECK_CARD_HEIGHT + Math.max(0, visibleCards.length - 1) * 11
    : SEED_HEIGHT;

  return (
    <div
      ref={wrapRef}
      className="expanded-notif-curtain-wrap"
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
            custom={{ fullWidth, deckHeight }}
            variants={deckVariants}
            initial="seed"
            animate="open"
            exit="exit"
          >
            <motion.div
              className="expanded-notif-bedo-tether"
              aria-hidden="true"
              initial={{ opacity: 0, scaleX: 0.55, scaleY: 0.25 }}
              animate={{
                opacity: [0, 0.9, 0.22],
                scaleX: [0.55, 1.15, 0.92],
                scaleY: [0.25, 1.2, 0.72],
                transition: { duration: 0.42, times: [0, 0.35, 1], ease: [0.22, 1, 0.36, 1] },
              }}
              exit={{
                opacity: [0.22, 0.95, 0],
                scaleX: [0.92, 0.7, 0.4],
                scaleY: [0.72, 1.28, 0.2],
                transition: { duration: 0.28, times: [0, 0.45, 1], ease: [0.38, 0, 0.2, 1] },
              }}
            />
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
