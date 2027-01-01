import React, { useLayoutEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { isFocusCompletionNotification } from '../../focus/focusCompletionPolicy.mjs';
import { shouldMountCollapsedLayer } from '../../performance/memoryHygiene.mjs';
import NotifToastContent from '../NotifToastContent';
import { NOTIF_TOAST_HOVER_MAX_HEIGHT } from '../../notifications/notifToastSizing.mjs';
import { TransferShortcut } from '../drop/WhatsAppTransfers';
import { NotifBrandIcon, NotificationAvatar } from '../../notifications/notificationVisuals';

export default function NotifToastLayer({ activeToastBanner, bodyRef, handleCycleToastStack, handleDismissToastNotification, handleToastStackHoverChange, isHoverExpanded = false, isNotifStackHovered, islandMode, islandSettings, notifBrand, notifPresentation, openNotification, resolveNotifBrand, t, toastNotifStack, toastStayMs, transitionKind = 'arrive' }) {
  const visible = islandMode === 'notif-toast';
  const reduced = useReducedMotion();
  const [retained, setRetained] = useState(false);
  useLayoutEffect(() => {
    if (visible || reduced) {
      setRetained(visible && !reduced);
      return;
    }
    if (!retained) return;
    // Keep the outgoing content only for the shell's initial crossfade.
    const timer = setTimeout(() => setRetained(false), 90);
    return () => clearTimeout(timer);
  }, [visible, reduced, retained]);
  return (
        <div
          className={`morph-layer layer-notif-toast ${islandMode === 'notif-toast' ? 'is-visible' : ''} ${isNotifStackHovered ? 'is-paused' : ''} ${isHoverExpanded ? 'is-hover-expanded' : ''} ${notifPresentation.kind === 'audio' || notifPresentation.kind === 'video' ? 'is-call-notification' : ''} ${isFocusCompletionNotification(activeToastBanner) ? 'is-focus-complete' : ''}`}
          role="button"
          tabIndex={0}
          aria-description={t('topbar.openApp')}
          style={{ '--notif-stay-ms': `${toastStayMs}ms`, '--notif-max-height': `${NOTIF_TOAST_HOVER_MAX_HEIGHT}px` }}
          onMouseEnter={() => handleToastStackHoverChange(true)}
          onMouseLeave={() => handleToastStackHoverChange(false)}
          onWheel={(event) => {
            if (toastNotifStack.length <= 1) return;
            event.stopPropagation();
            const body = event.target.closest('.notif-kinetic-body');
            if (body && body.scrollHeight > body.clientHeight) return;
            handleCycleToastStack(event.deltaY >= 0 ? 1 : -1);
          }}
          onClick={(event) => {
            event.stopPropagation();
            openNotification(activeToastBanner);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              openNotification(activeToastBanner);
            }
          }}
        >
          {shouldMountCollapsedLayer('notif-toast', islandMode, retained) && (
          <NotifToastContent
            bodyRef={bodyRef}
            notifKey={activeToastBanner.id || activeToastBanner.title}
            transitionKind={transitionKind}
            avatarNode={
              <NotificationAvatar
                banner={activeToastBanner}
                brand={notifBrand.brand}
                presentation={notifPresentation}
                roboAppearance={islandSettings}
              />
            }
            presentation={notifPresentation}
            stackCount={toastNotifStack.length}
            trailingPreviewNodes={toastNotifStack.slice(1, 3).map((item) => {
              const accent = resolveNotifBrand(item, item?.logoAccent);
              return (
                <NotifBrandIcon
                  key={item.id}
                  brand={accent?.brand}
                  logo={item.logo}
                  appName={item.app}
                  banner={item}
                  roboAppearance={islandSettings}
                />
              );
            })}
            onCycleStack={() => handleCycleToastStack(1)}
            onDismiss={() => handleDismissToastNotification(activeToastBanner.id)}
            dismissLabel={t('notif.dismissAria')}
            cycleLabel={t('notif.stackCycleTitle')}
            trailingNode={
              isFocusCompletionNotification(activeToastBanner) && activeToastBanner.durationLabel ? (
                <span className="focus-complete-pill">{activeToastBanner.durationLabel}</span>
              ) : visible && <TransferShortcut key={activeToastBanner.id} banner={activeToastBanner} />
            }
          />
          )}
        </div>
  );
}
