import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import NotificationControls from './notifications/NotificationControls';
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

      <NotificationControls
        count={stackCount}
        icons={trailingPreviewNodes ?? []}
        cycleLabel={cycleLabel}
        dismissLabel={dismissLabel}
        onCycle={onCycleStack}
        onDismiss={onDismiss}
      >
        {trailingNode}
      </NotificationControls>

      <div className="notif-toast-countdown-track" aria-hidden="true">
        <div key={notifKey} className="notif-toast-countdown-bar" />
      </div>
    </>
  );
}
