import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import NotificationText from '../NotificationText';

const FRONT_SLOT_SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.85,
};

export default function NotifToastContent({
  avatarNode,
  presentation,
  trailingNode = null,
  trailingPreviewNodes = [],
  notifKey = undefined,
  stackCount = 1,
  onCycleStack = null,
  onDismiss = null,
  dismissLabel = 'Dismiss',
  cycleLabel = 'Cycle notifications',
}) {
  const hasSubtitle = Boolean(
    presentation.subtitle &&
      presentation.subtitle.trim() &&
      presentation.subtitle !== presentation.title &&
      presentation.subtitle !== presentation.app
  );

  const showControls = Boolean(trailingNode || stackCount > 1 || onDismiss);
  const previewIcons = Array.isArray(trailingPreviewNodes) ? trailingPreviewNodes.slice(0, 2) : [];

  return (
    <>
      <div className="notif-toast-ambient" aria-hidden="true" />
      <div className="notif-toast-sheen" aria-hidden="true" />

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={notifKey || presentation.title || 'notif-front'}
          className="notif-kinetic-slot"
          initial={{ opacity: 0, y: -16, scale: 0.95, filter: 'blur(3px)' }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
          exit={{
            opacity: 0,
            y: 18,
            scale: 0.92,
            filter: 'blur(2px)',
            transition: { duration: 0.2, ease: [0.32, 0, 0.2, 1] },
          }}
          transition={FRONT_SLOT_SPRING}
        >
          <div className="notif-toast-hero">{avatarNode}</div>

          <div className="notif-kinetic-body">
            <div className="notif-kinetic-title">
              <NotificationText text={presentation.title} />
            </div>
            {hasSubtitle && (
              <div className="notif-kinetic-sub">
                <NotificationText text={presentation.subtitle} />
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {showControls && (
        <div className="notif-front-controls">
          {trailingNode}
          {stackCount > 1 && (
            <button
              type="button"
              className="notif-trailing-peek-pill"
              title={cycleLabel}
              aria-label={cycleLabel}
              onClick={(event) => {
                event.stopPropagation();
                onCycleStack?.();
              }}
            >
              {previewIcons.length > 0 && (
                <span className="notif-mini-icon-cluster" aria-hidden="true">
                  {previewIcons.map((iconNode, idx) => (
                    <span
                      key={idx}
                      className="notif-mini-app-icon"
                      style={{ zIndex: previewIcons.length - idx }}
                    >
                      {iconNode}
                    </span>
                  ))}
                </span>
              )}
              <span className="notif-peek-count">+{stackCount - 1}</span>
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              className="notif-dismiss-orb"
              aria-label={dismissLabel}
              title={dismissLabel}
              onClick={(event) => {
                event.stopPropagation();
                onDismiss();
              }}
            >
              <X size={12} strokeWidth={2.4} />
            </button>
          )}
        </div>
      )}

      <div className="notif-toast-countdown-track" aria-hidden="true">
        <div key={notifKey} className="notif-toast-countdown-bar" />
      </div>
    </>
  );
}
