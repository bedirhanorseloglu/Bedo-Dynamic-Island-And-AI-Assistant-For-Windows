export const FOCUS_COMPLETE_NOTIFICATION_KIND = 'focus-complete';

const COLLAPSED_MODES = new Set([
  'idle',
  'idle-live',
  'mini-progress',
  'music-bar',
  'focus-bar',
  'focus-bar-media',
]);

export function isTurkishLanguage(language) {
  const s = String(language || '').trim().toLowerCase();
  return (
    s === 'tr' ||
    s === 'tr-tr' ||
    s === 'türkçe' ||
    s === 'turkce' ||
    s === 'turkish' ||
    s.startsWith('tr-')
  );
}

export function buildFocusCompletionNotification({
  focusMinutes = 25,
  language = 'tr',
  id,
} = {}) {
  const mins = Math.max(1, Math.round(Number(focusMinutes) || 25));
  const isTr = isTurkishLanguage(language);

  return {
    id: id || `focus_complete_${Date.now()}`,
    app: isTr ? 'Bedo Odak' : 'Bedo Focus',
    appId: 'com.bedo.focus',
    notificationKind: FOCUS_COMPLETE_NOTIFICATION_KIND,
    focusMinutes: mins,
    durationLabel: isTr ? `${mins} dk` : `${mins} min`,
    accentHex: '#B085F5',
    accentRgb: '176, 133, 245',
    accentSecondaryHex: '#8B5CF6',
    accentSecondaryRgb: '139, 92, 246',
    title: isTr ? 'Odak tamamlandı' : 'Focus complete',
    body: isTr ? 'Kısa bir mola zamanı' : 'Time for a short break',
  };
}

export function isFocusCompletionNotification(notification) {
  if (!notification || typeof notification !== 'object') return false;
  return (
    notification.notificationKind === FOCUS_COMPLETE_NOTIFICATION_KIND ||
    String(notification.appId || '').trim().toLowerCase() === 'com.bedo.focus'
  );
}

export function shouldBypassNotificationFilters(notification) {
  if (!notification || typeof notification !== 'object') return false;
  if (isFocusCompletionNotification(notification)) {
    return {
      bypassWindowsNotificationsToggle: true,
      bypassModeMute: true,
      bypassFocusTimerSuppression: true,
      bypassDoNotDisturb: true,
    };
  }
  if (notification.notificationKind === 'release-whats-new') {
    return {
      bypassWindowsNotificationsToggle: true,
      bypassModeMute: false,
      bypassFocusTimerSuppression: false,
      bypassDoNotDisturb: false,
    };
  }
  return {
    bypassWindowsNotificationsToggle: false,
    bypassModeMute: false,
    bypassFocusTimerSuppression: false,
    bypassDoNotDisturb: false,
  };
}

export function resolvePostToastMode({ prevMode, resolvedCollapsedMode = 'idle' } = {}) {
  if (!prevMode || prevMode === 'peek' || COLLAPSED_MODES.has(prevMode)) {
    return resolvedCollapsedMode || 'idle';
  }
  return prevMode;
}

const PROTECTED_OVERLAY_MODES = new Set([
  'expanded',
  'bedo-live',
  'operator-live',
  'battery',
  'hud',
  'notif-toast',
  'peek',
]);

export function shouldSyncCollapsedIslandMode({ currentMode, isShowingNotifToast = false } = {}) {
  if (isShowingNotifToast) return false;
  return !PROTECTED_OVERLAY_MODES.has(currentMode);
}
