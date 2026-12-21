import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOCUS_COMPLETE_NOTIFICATION_KIND,
  buildFocusCompletionNotification,
  isFocusCompletionNotification,
  isTurkishLanguage,
  resolvePostToastMode,
  shouldBypassNotificationFilters,
  shouldSyncCollapsedIslandMode,
} from '../src/focus/focusCompletionPolicy.mjs';
import { shouldPersistNotification } from '../src/notification-history-policy.mjs';

test('buildFocusCompletionNotification handles Türkçe/tr/Turkish and English properly without sparkles', () => {
  assert.equal(isTurkishLanguage('Türkçe'), true);
  assert.equal(isTurkishLanguage('turkce'), true);
  assert.equal(isTurkishLanguage('Turkish'), true);
  assert.equal(isTurkishLanguage('tr'), true);
  assert.equal(isTurkishLanguage('tr-TR'), true);
  assert.equal(isTurkishLanguage('English'), false);

  const trNotif = buildFocusCompletionNotification({
    focusMinutes: 25,
    language: 'Türkçe',
    id: 'focus_test_tr',
  });
  assert.equal(trNotif.id, 'focus_test_tr');
  assert.equal(trNotif.app, 'Bedo Odak');
  assert.equal(trNotif.appId, 'com.bedo.focus');
  assert.equal(trNotif.notificationKind, FOCUS_COMPLETE_NOTIFICATION_KIND);
  assert.equal(trNotif.title, 'Odak tamamlandı');
  assert.equal(trNotif.body, 'Kısa bir mola zamanı');
  assert.equal(trNotif.durationLabel, '25 dk');
  assert.equal(trNotif.accentHex, '#B085F5');
  assert.equal(trNotif.title.includes('✨'), false);
  assert.equal(trNotif.body.includes('✨'), false);

  const enNotif = buildFocusCompletionNotification({
    focusMinutes: 45,
    language: 'English',
    id: 'focus_test_en',
  });
  assert.equal(enNotif.app, 'Bedo Focus');
  assert.equal(enNotif.title, 'Focus complete');
  assert.equal(enNotif.body, 'Time for a short break');
  assert.equal(enNotif.durationLabel, '45 min');
  assert.equal(enNotif.title.includes('✨'), false);
  assert.equal(enNotif.body.includes('✨'), false);
});

test('focus completion notification bypasses Focus Mode mute, DND, and Windows notification toggle', () => {
  const notif = buildFocusCompletionNotification({ focusMinutes: 25, language: 'tr' });
  assert.equal(isFocusCompletionNotification(notif), true);
  assert.equal(shouldPersistNotification(notif), true);

  const bypass = shouldBypassNotificationFilters(notif);
  assert.deepEqual(bypass, {
    bypassWindowsNotificationsToggle: true,
    bypassModeMute: true,
    bypassFocusTimerSuppression: true,
    bypassDoNotDisturb: true,
  });

  const regularNotif = { app: 'WhatsApp', appId: 'whatsapp', title: 'Selam' };
  assert.equal(isFocusCompletionNotification(regularNotif), false);
  assert.deepEqual(shouldBypassNotificationFilters(regularNotif), {
    bypassWindowsNotificationsToggle: false,
    bypassModeMute: false,
    bypassFocusTimerSuppression: false,
    bypassDoNotDisturb: false,
  });
});

test('resolvePostToastMode returns up-to-date collapsed mode instead of stale focus-bar', () => {
  assert.equal(
    resolvePostToastMode({ prevMode: 'focus-bar', resolvedCollapsedMode: 'idle' }),
    'idle'
  );
  assert.equal(
    resolvePostToastMode({ prevMode: 'focus-bar-media', resolvedCollapsedMode: 'music-bar' }),
    'music-bar'
  );
  assert.equal(
    resolvePostToastMode({ prevMode: 'bedo-live', resolvedCollapsedMode: 'idle' }),
    'bedo-live'
  );
});

test('shouldSyncCollapsedIslandMode does not clobber a newly queued notif-toast in the same commit', () => {
  assert.equal(
    shouldSyncCollapsedIslandMode({ currentMode: 'focus-bar', isShowingNotifToast: true }),
    false
  );
  assert.equal(
    shouldSyncCollapsedIslandMode({ currentMode: 'notif-toast', isShowingNotifToast: false }),
    false
  );
  assert.equal(
    shouldSyncCollapsedIslandMode({ currentMode: 'focus-bar', isShowingNotifToast: false }),
    true
  );
  assert.equal(
    shouldSyncCollapsedIslandMode({ currentMode: 'idle', isShowingNotifToast: false }),
    true
  );
  assert.equal(
    shouldSyncCollapsedIslandMode({ currentMode: 'peek', isShowingNotifToast: false }),
    false
  );
});

test('resolvePostToastMode never resurfaces expired peek overlay after a toast', () => {
  assert.equal(
    resolvePostToastMode({ prevMode: 'peek', resolvedCollapsedMode: 'idle' }),
    'idle'
  );
  assert.equal(
    resolvePostToastMode({ prevMode: 'peek', resolvedCollapsedMode: 'music-bar' }),
    'music-bar'
  );
});
