import React from 'react';
import { isFocusCompletionNotification } from '../../focus/focusCompletionPolicy.mjs';
import { shouldMountCollapsedLayer } from '../../performance/memoryHygiene.mjs';
import NotifToastContent from '../NotifToastContent';
import { NotifBrandIcon, NotificationAvatar } from '../../notifications/notificationVisuals';

export default function NotifToastLayer({ activeToastBanner, handleCycleToastStack, handleDismissToastNotification, handleToastStackHoverChange, isNotifStackHovered, islandMode, islandSettings, notifBrand, notifPresentation, openNotification, resolveNotifBrand, t, toastNotifStack, toastStayMs }) {
  return (
        <div
          className={`morph-layer layer-notif-toast ${islandMode === 'notif-toast' ? 'is-visible' : ''} ${isNotifStackHovered ? 'is-paused' : ''} ${notifPresentation.kind === 'audio' || notifPresentation.kind === 'video' ? 'is-call-notification' : ''} ${isFocusCompletionNotification(activeToastBanner) ? 'is-focus-complete' : ''}`}
          role="button"
          tabIndex={0}
          title={t('topbar.openApp')}
          style={{ '--notif-stay-ms': `${toastStayMs}ms` }}
          onMouseEnter={() => handleToastStackHoverChange(true)}
          onMouseLeave={() => handleToastStackHoverChange(false)}
          onWheel={(event) => {
            if (toastNotifStack.length <= 1) return;
            event.stopPropagation();
            handleCycleToastStack(event.deltaY >= 0 ? 1 : -1);
          }}
          onClick={(event) => {
            event.stopPropagation();
            openNotification(activeToastBanner);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              openNotification(activeToastBanner);
            }
          }}
        >
          {shouldMountCollapsedLayer('notif-toast', islandMode) && (
          <NotifToastContent
            notifKey={activeToastBanner.id || activeToastBanner.title}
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
              ) : null
            }
          />
          )}
        </div>
  );
}
