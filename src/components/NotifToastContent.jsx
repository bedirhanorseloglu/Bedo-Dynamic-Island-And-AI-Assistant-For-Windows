import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import NotificationText from '../NotificationText';
import { toastExitMotion, toastSlotMotion } from '../notifications/toastMotion.mjs';
import './notifications/toast-motion.css';
import './notifications/toast-surface.css';

export default function NotifToastContent({
  bodyRef,
  avatarNode,
  presentation,
  trailingNode = null,
  trailingPreviewNodes = [],
  notifKey = undefined,
  transitionKind = 'arrive',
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

  const reducedMotion = useReducedMotion();

  return (
    <>
      <div className="notif-toast-ambient" aria-hidden="true" />

      <AnimatePresence mode="popLayout" initial={false} custom={transitionKind === 'dismiss-front'}>
        <motion.div
          key={notifKey || presentation.title || 'notif-front'}
          className="notif-kinetic-slot"
          {...toastSlotMotion(transitionKind, reducedMotion)}
          variants={{ leave: dismissed => toastExitMotion(dismissed, reducedMotion) }}
          exit="leave"
        >
          <div className="notif-toast-hero">{avatarNode}</div>

          <div ref={bodyRef} className="notif-kinetic-body">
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
              onPointerDown={(event) => event.stopPropagation()}
              onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.preventDefault();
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
              <span key={stackCount} className="notif-peek-count">+{stackCount - 1}</span>
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              className="notif-dismiss-orb"
              aria-label={dismissLabel}
              title={dismissLabel}
              onPointerDown={(event) => event.stopPropagation()}
              onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.preventDefault();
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
