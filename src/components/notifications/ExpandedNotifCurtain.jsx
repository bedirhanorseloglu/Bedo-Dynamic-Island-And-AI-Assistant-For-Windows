import React, { useRef } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import NotificationControls from './NotificationControls';
import './notification-stack.css';
import './curtain-motion.css';
import { curtainMotion } from '../../notifications/curtainMotion.mjs';
import { curtainCardPose, curtainLayout } from '../../notifications/curtainLayout.mjs';

const DECK_SPRING = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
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
  const reduced = useReducedMotion();
  const didDragRef = useRef(false);
  const isFront = index === 0;
  const accent = resolveBrand(item, item?.logoAccent);
  const presentation = resolvePresentation(item, langCode);
  const title = String(presentation.title || item.title || item.app || '').trim();
  const rawSub = String(presentation.subtitle || item.body || '').trim();
  const hasSub = Boolean(rawSub && rawSub !== title && rawSub !== presentation.app);

  const targetPose = curtainCardPose(index, isPaused);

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
        if (event.target !== event.currentTarget) return;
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

        <NotificationControls
          count={isFront ? totalCount : 1}
          icons={isFront && renderMiniIcon ? trailingItems.map(trail => (
            <React.Fragment key={trail.id}>
              {renderMiniIcon(trail, resolveBrand(trail, trail.logoAccent))}
            </React.Fragment>
          )) : []}
          cycleLabel={t('notif.stackCycleTitle')}
          dismissLabel={t('notif.dismissAria')}
          onCycle={() => onCycleStack?.(1)}
          onDismiss={isFront || isPaused ? () => onDismissNotification?.(item.id) : null}
        />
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
  footerY,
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
          initial={{ opacity: 0, y: footerY - (reduced ? 0 : 8) }}
          animate={{ opacity: 1, y: footerY }}
          exit={{ opacity: 0, y: footerY - (reduced ? 0 : 8) }}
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
  const layout = curtainLayout(hasContent ? items.length : 0, isPaused);
  const visibleCards = items.slice(0, layout.visible);
  const trailingItems = visibleCards.slice(1);

  const frontAccent = hasContent ? resolveBrand(visibleCards[0], visibleCards[0]?.logoAccent) : null;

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
            {...curtainMotion(layout.height, reduced)}
          >
            <div className="expanded-notif-bedo-tether" aria-hidden="true" />
            <DeckInner
              visibleCards={visibleCards}
              itemsCount={items.length}
              trailingItems={trailingItems}
              overflowCount={layout.overflow}
              footerY={layout.footerY}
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
