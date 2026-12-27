import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

const {
  isWhatsAppNotification,
  isCallLikeNotification,
  normalizeNotificationText,
  extractNotificationMessageKey,
  buildContentFingerprint,
  isSubstantialMessageBody,
  extractToastTextFromXml,
  filetimeToUnixMs,
  createNotificationDedupeGuard,
} = require('../electron/notification-dedupe.cjs');

const WA_APP_ID = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App';
const HOUR_MS = 60 * 60 * 1000;

test('extractNotificationMessageKey handles WhatsApp encoded/unencoded keys, generic IDs, and ignores chat-only keys', () => {
  assert.equal(isWhatsAppNotification({ app: 'WhatsApp' }), true);
  assert.equal(isWhatsAppNotification({ appId: WA_APP_ID }), true);
  assert.equal(isWhatsAppNotification({ app: 'Slack', appId: 'com.squirrel.slack.slack' }), false);

  // WhatsApp URL-encoded key
  const encodedLaunch = 'action=Click&key=msg%3Afalse_120363420920751533%40g.us_3EB0ABCD1234EF&tag=120363420920751533%40g.us';
  assert.equal(
    extractNotificationMessageKey({ app: 'WhatsApp', appId: WA_APP_ID, toastLaunch: encodedLaunch }),
    'wa-key:msg:false_120363420920751533@g.us_3EB0ABCD1234EF'
  );

  // WhatsApp unencoded key
  const rawLaunch = 'action=Click&key=msg:false_905551112233@c.us_AABBCCDDEE1122&tag=905551112233@c.us';
  assert.equal(
    extractNotificationMessageKey({ app: 'WhatsApp', appId: WA_APP_ID, toastLaunch: rawLaunch }),
    'wa-key:msg:false_905551112233@c.us_AABBCCDDEE1122'
  );

  // WhatsApp key identical to tag (chat-only) should be ignored
  assert.equal(
    extractNotificationMessageKey({
      app: 'WhatsApp',
      appId: WA_APP_ID,
      toastLaunch: 'action=Click&key=120363420920751533@g.us&tag=120363420920751533@g.us',
    }),
    ''
  );

  // Generic KV & JSON per-message IDs
  assert.equal(
    extractNotificationMessageKey({
      app: 'Telegram',
      appId: 'Telegram.TelegramDesktop',
      toastLaunch: 'action=open&messageId=987654&chatId=12345',
    }),
    'msg-key:telegram.telegramdesktop:messageId:987654'
  );
  assert.equal(
    extractNotificationMessageKey({
      app: 'Teams',
      appId: 'MSTeams_8wekyb3d8bbwe!MSTeams',
      toastLaunch: JSON.stringify({ conversationId: '19:abc@thread', message_id: 'msg-42-xyz' }),
    }),
    'msg-key:msteams_8wekyb3d8bbwe!msteams:message_id:msg-42-xyz'
  );

  // Chat-only JSON & KV payloads must never yield a message key
  assert.equal(
    extractNotificationMessageKey({
      app: 'Teams',
      appId: 'MSTeams_8wekyb3d8bbwe!MSTeams',
      toastLaunch: JSON.stringify({ conversationId: '19:abc@thread', threadId: 't-12345' }),
    }),
    ''
  );
  assert.equal(
    extractNotificationMessageKey({
      app: 'WhatsApp',
      appId: WA_APP_ID,
      toastLaunch: 'action=Click&tag=120363420920751533@g.us',
    }),
    ''
  );
});

test('extractToastTextFromXml, normalizeNotificationText, and filetimeToUnixMs parse correctly', () => {
  const xml = `<toast><visual><binding template="ToastGeneric"><text>Ahmet &amp; Mehmet</text><text>Merhaba dünya</text><text>İkinci satır</text></binding></visual></toast>`;
  assert.deepEqual(extractToastTextFromXml(xml), {
    title: 'Ahmet & Mehmet',
    body: 'Merhaba dünya\nİkinci satır',
  });

  assert.equal(normalizeNotificationText(' \u200B Merhaba\n\n  Dünya\uFEFF '), 'merhaba dünya');
  assert.equal(isSubstantialMessageBody('Tamam'), false);
  assert.equal(isSubstantialMessageBody('Bugün akşam görüşelim mi?'), true);
  assert.ok(buildContentFingerprint({ appId: WA_APP_ID, title: 'Ali', body: 'Selam' }));
  assert.equal(buildContentFingerprint({ appId: WA_APP_ID, title: '   ', body: '' }), '');

  // 134427701332201664 -> 2026-12-26T14:48:53.220Z
  assert.equal(new Date(filetimeToUnixMs(134427701332201664n)).toISOString(), '2026-12-26T14:48:53.220Z');
  assert.equal(new Date(filetimeToUnixMs('134427701332201664')).toISOString(), '2026-12-26T14:48:53.220Z');
  assert.equal(filetimeToUnixMs(0n), 0);
  assert.equal(filetimeToUnixMs('invalid'), 0);
});

test('stale createdAt (> 90s / 2h old) is rejected even with a fresh notification ID', () => {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });

  const staleRes = guard.evaluate({
    id: '90001',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Ahmet',
    body: 'Eski mesaj içeriği burada',
    createdAt: clock - 2 * HOUR_MS,
  });
  assert.equal(staleRes.allow, false);
  assert.equal(staleRes.reason, 'stale-creation-time');

  // Fresh notification is allowed
  const freshRes = guard.evaluate({
    id: '90002',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Ahmet',
    body: 'Yeni mesaj içeriği burada',
    createdAt: clock - 10_000,
  });
  assert.equal(freshRes.allow, true);
});

test('duplicate ID persists across restarts and hashes sensitive message data on disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-dedupe-test-'));
  const statePath = path.join(tmpDir, 'notification-dedupe-state.json');
  const clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const secretPhone = '905559876543@c.us';
  const secretBody = 'Cok gizli toplantı şifresi 123456';

  try {
    const guard1 = createNotificationDedupeGuard({ stateFilePath: statePath, now: () => clock });
    const first = guard1.evaluate({
      id: '12345',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Gizli Kişi',
      body: secretBody,
      createdAt: clock - 1000,
      toastLaunch: `action=Click&key=msg:false_${secretPhone}_ABCDEF123456&tag=${secretPhone}`,
    });
    assert.equal(first.allow, true);
    guard1.flush();

    const diskRaw = fs.readFileSync(statePath, 'utf8');
    assert.ok(!diskRaw.includes(secretPhone), 'persisted state must never contain raw phone/JID');
    assert.ok(!diskRaw.includes(secretBody), 'persisted state must never contain raw message body');
    assert.ok(!diskRaw.includes('Gizli Kişi'), 'persisted state must never contain raw sender title');
    assert.ok(!diskRaw.includes('ABCDEF123456'), 'persisted state must never contain raw message key');

    // Restart guard 2 hours later -> same ID still rejected
    const guard2 = createNotificationDedupeGuard({
      stateFilePath: statePath,
      now: () => clock + 2 * HOUR_MS,
    });
    const replay = guard2.evaluate({
      id: '12345',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Gizli Kişi',
      body: secretBody,
      createdAt: clock + 2 * HOUR_MS - 1000,
    });
    assert.equal(replay.allow, false);
    assert.equal(replay.reason, 'duplicate-id');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('WhatsApp replay 2 hours later with NEW Id and NEW createdAt but SAME stanza key is blocked', () => {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });
  const launch = 'action=Click&key=msg%3Afalse_120363420920751533%40g.us_3EB0DEAD111122&tag=120363420920751533%40g.us';

  assert.equal(
    guard.evaluate({
      id: '100',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Proje Grubu',
      body: 'Toplantı saat 17:00 oldu',
      createdAt: clock - 1000,
      toastLaunch: launch,
    }).allow,
    true
  );

  clock += 2 * HOUR_MS;

  const replay = guard.evaluate({
    id: '205',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Proje Grubu',
    body: 'Toplantı saat 17:00 oldu',
    createdAt: clock - 1000,
    toastLaunch: launch,
  });
  assert.equal(replay.allow, false);
  assert.equal(replay.reason, 'duplicate-message-key');
});

test('two distinct WhatsApp messages with identical short text and DIFFERENT keys are both allowed', () => {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });

  const first = guard.evaluate({
    id: '301',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Mehmet',
    body: 'Tamam',
    createdAt: clock,
    toastLaunch: 'action=Click&key=msg:false_905551112233@c.us_KEY_ONE_111111&tag=905551112233@c.us',
  });
  assert.equal(first.allow, true);

  clock += 2000;

  const second = guard.evaluate({
    id: '302',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Mehmet',
    body: 'Tamam',
    createdAt: clock,
    toastLaunch: 'action=Click&key=msg:false_905551112233@c.us_KEY_TWO_222222&tag=905551112233@c.us',
  });
  assert.equal(second.allow, true);
});

test('WhatsApp fallback without toastLaunch blocks replayed substantial messages and short bursts, allows later short replies', () => {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });

  // Substantial message without launch metadata
  assert.equal(
    guard.evaluate({
      id: '401',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Ayşe',
      body: 'Akşam yemeği için saat yedide buluşalım mı?',
      createdAt: clock,
    }).allow,
    true
  );

  // Replayed 2 hours later with new ID and no launch metadata -> blocked
  clock += 2 * HOUR_MS;
  const subReplay = guard.evaluate({
    id: '402',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Ayşe',
    body: 'Akşam yemeği için saat yedide buluşalım mı?',
    createdAt: clock,
  });
  assert.equal(subReplay.allow, false);
  assert.equal(subReplay.reason, 'duplicate-content');

  // Short reply without launch metadata
  assert.equal(
    guard.evaluate({
      id: '403',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Ayşe',
      body: 'Tamam',
      createdAt: clock,
    }).allow,
    true
  );

  // Short burst within 15s -> blocked
  clock += 5_000;
  assert.equal(
    guard.evaluate({
      id: '404',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Ayşe',
      body: 'Tamam',
      createdAt: clock,
    }).allow,
    false
  );

  // Short reply 2 minutes later -> allowed
  clock += 2 * 60_000;
  assert.equal(
    guard.evaluate({
      id: '405',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Ayşe',
      body: 'Tamam',
      createdAt: clock,
    }).allow,
    true
  );
});

test('call notifications are not blocked by long-window content dedupe', () => {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });
  assert.equal(isCallLikeNotification({ title: 'Ali', body: 'Sesli arama geliyor...' }), true);

  assert.equal(
    guard.evaluate({
      id: '501',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Ali',
      body: 'Gelen sesli arama seni arıyor',
      createdAt: clock,
    }).allow,
    true
  );

  clock += 2 * 60_000;
  assert.equal(
    guard.evaluate({
      id: '502',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Ali',
      body: 'Gelen sesli arama seni arıyor',
      createdAt: clock,
    }).allow,
    true
  );
});

test('rememberLateMetadata records late exact-ID WhatsApp key to block later new-ID replay', () => {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });

  assert.equal(
    guard.evaluate({
      id: '601',
      app: 'WhatsApp',
      appId: WA_APP_ID,
      title: 'Can',
      body: 'Ok',
      createdAt: clock,
      toastLaunch: '',
    }).allow,
    true
  );

  guard.rememberLateMetadata({
    id: '601',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    toastLaunch: 'action=Click&key=msg:false_905551234567@c.us_LATE_KEY_999999&tag=905551234567@c.us',
  });

  clock += 2 * HOUR_MS;
  const replay = guard.evaluate({
    id: '602',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Can',
    body: 'Ok',
    createdAt: clock,
    toastLaunch: 'action=Click&key=msg:false_905551234567@c.us_LATE_KEY_999999&tag=905551234567@c.us',
  });
  assert.equal(replay.allow, false);
  assert.equal(replay.reason, 'duplicate-message-key');
});

test('seedBaseline seeds old Action Center toasts while skipping brand-new ones', () => {
  const clock = Date.UTC(2026, 11, 26, 15, 0, 0);
  const guard = createNotificationDedupeGuard({ now: () => clock });

  const { seededCount } = guard.seedBaseline(
    [
      {
        id: '701',
        appId: WA_APP_ID,
        title: 'Eski Grup',
        body: 'Eski bildirim metni burada duruyor',
        toastLaunch: 'action=Click&key=msg:false_120363@g.us_OLD_SEED_KEY_1111&tag=120363@g.us',
        createdAt: clock - 30_000,
      },
      {
        id: '702',
        appId: WA_APP_ID,
        title: 'Yeni Kişi',
        body: 'Az önce geldi',
        toastLaunch: 'action=Click&key=msg:false_90555@c.us_BRAND_NEW_KEY_2222&tag=90555@c.us',
        createdAt: clock - 1_000,
      },
    ],
    { minAgeMs: 5_000 }
  );

  assert.equal(seededCount, 1);

  // Old seeded key replayed with new ID & fresh timestamp -> blocked
  const oldReplay = guard.evaluate({
    id: '799',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Eski Grup',
    body: 'Eski bildirim metni burada duruyor',
    toastLaunch: 'action=Click&key=msg:false_120363@g.us_OLD_SEED_KEY_1111&tag=120363@g.us',
    createdAt: clock,
  });
  assert.equal(oldReplay.allow, false);
  assert.equal(oldReplay.reason, 'duplicate-message-key');

  // Brand-new toast was NOT seeded -> allowed
  const brandNew = guard.evaluate({
    id: '702',
    app: 'WhatsApp',
    appId: WA_APP_ID,
    title: 'Yeni Kişi',
    body: 'Az önce geldi',
    toastLaunch: 'action=Click&key=msg:false_90555@c.us_BRAND_NEW_KEY_2222&tag=90555@c.us',
    createdAt: clock,
  });
  assert.equal(brandNew.allow, true);
});

test('win-system-watcher.ps1 parses cleanly and enforces freshness + createdAt forwarding', { skip: process.platform !== 'win32' }, () => {
  const watcherPath = path.join(ROOT, 'electron', 'win-system-watcher.ps1');
  const watcherSrc = fs.readFileSync(watcherPath, 'utf8');

  assert.ok(watcherSrc.includes('$ageSec -le 90'), 'watcher must enforce 90s freshness window');
  assert.ok(watcherSrc.includes('createdAt = $createdAtMs'), 'watcher must forward createdAt timestamp');
  assert.ok(watcherSrc.includes('$seenNotifIds.Count -gt 1500'), 'watcher must retain seen IDs with bounded pruning');

  const parseErrorsJson = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($env:BEDO_WATCHER_PS1, [ref]$tokens, [ref]$errors); @($errors | ForEach-Object { $_.Message }) | ConvertTo-Json -Compress',
    ],
    {
      windowsHide: true,
      encoding: 'utf8',
      env: { ...process.env, BEDO_WATCHER_PS1: watcherPath },
    }
  ).trim();

  const parseErrors = parseErrorsJson ? JSON.parse(parseErrorsJson) : [];
  assert.deepEqual(Array.isArray(parseErrors) ? parseErrors : [parseErrors], []);
});
