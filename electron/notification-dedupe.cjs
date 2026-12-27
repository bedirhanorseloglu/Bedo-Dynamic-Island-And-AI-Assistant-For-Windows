'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { decodeXmlAttrEntities, parseToastPayloadXml } = require('./notification-activator.cjs');

const SCHEMA_VERSION = 1;
const FILETIME_EPOCH_DIFF_MS = 11644473600000n;
const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const WHATSAPP_RE = /whatsapp/i;
const CALL_LIKE_RE = /voice call|audio call|video call|incoming call|calling you|sesli arama|görüntülü arama|sesli çağrı|görüntülü çağrı|seni arıyor|aranıyor/i;
const EXPLICIT_MSG_KEY_PARAMS = [
  'messageId',
  'message_id',
  'msgId',
  'msg_id',
  'stanzaId',
  'itemId',
  'notificationId',
];

function hashHex(value, length = 32) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, length);
}

function isWhatsAppNotification({ app = '', appId = '' } = {}) {
  return WHATSAPP_RE.test(String(app || '')) || WHATSAPP_RE.test(String(appId || ''));
}

function isCallLikeNotification({ notificationKind = '', title = '', body = '' } = {}) {
  if (String(notificationKind || '').trim().toLowerCase() === 'call') {
    return true;
  }
  return CALL_LIKE_RE.test(`${title || ''} ${body || ''}`);
}

function normalizeNotificationText(value) {
  return String(value || '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractNotificationMessageKey({ app = '', appId = '', toastLaunch = '' } = {}) {
  const rawLaunch = String(toastLaunch || '').trim();
  if (!rawLaunch) return '';

  const normAppId = normalizeNotificationText(appId || app) || 'app';

  if (rawLaunch.includes('=')) {
    let params = null;
    try {
      params = new URLSearchParams(rawLaunch.startsWith('?') ? rawLaunch.slice(1) : rawLaunch);
    } catch {
      params = null;
    }

    if (params) {
      if (isWhatsAppNotification({ app, appId })) {
        const waKey = String(params.get('key') || '').trim();
        const waTag = String(params.get('tag') || '').trim();
        if (waKey.length >= 12 && waKey !== waTag) {
          return `wa-key:${waKey}`;
        }
      }

      for (const param of EXPLICIT_MSG_KEY_PARAMS) {
        const val = String(params.get(param) || '').trim();
        if (val.length >= 6) {
          return `msg-key:${normAppId}:${param}:${val}`;
        }
      }
    }
  }

  if (rawLaunch.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawLaunch);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const param of EXPLICIT_MSG_KEY_PARAMS) {
          const rawVal = parsed[param];
          if (rawVal === undefined || rawVal === null) continue;
          const val = String(rawVal).trim();
          if (val.length >= 6) {
            return `msg-key:${normAppId}:${param}:${val}`;
          }
        }
      }
    } catch {}
  }

  return '';
}

function buildContentFingerprint({ app = '', appId = '', title = '', body = '' } = {}) {
  const normApp = normalizeNotificationText(appId || app);
  const normTitle = normalizeNotificationText(title);
  const normBody = normalizeNotificationText(body);
  if (!normTitle && !normBody) return '';
  return `${normApp}|${normTitle}|${normBody}`;
}

function isSubstantialMessageBody(body) {
  const norm = normalizeNotificationText(body);
  if (!norm) return false;
  if (norm.length >= 14) return true;
  return norm.split(' ').filter(Boolean).length >= 3;
}

function extractToastTextFromXml(xmlText) {
  if (!xmlText || typeof xmlText !== 'string') {
    return { title: '', body: '' };
  }
  const texts = [];
  const re = /<text\b[^>]*>([\s\S]*?)<\/text>/gi;
  let match;
  while ((match = re.exec(xmlText)) !== null) {
    texts.push(decodeXmlAttrEntities(match[1]).trim());
  }
  return {
    title: texts[0] || '',
    body: texts.slice(1).join('\n'),
  };
}

function filetimeToUnixMs(rawFiletime) {
  try {
    let ft = 0n;
    if (typeof rawFiletime === 'bigint') {
      ft = rawFiletime;
    } else if (typeof rawFiletime === 'string') {
      const trimmed = rawFiletime.trim();
      if (!/^\d+$/.test(trimmed)) return 0;
      ft = BigInt(trimmed);
    } else if (typeof rawFiletime === 'number' && Number.isFinite(rawFiletime) && rawFiletime > 0) {
      ft = BigInt(Math.trunc(rawFiletime));
    } else {
      return 0;
    }
    if (ft <= 0n) return 0;
    const msBig = ft / 10000n - FILETIME_EPOCH_DIFF_MS;
    if (msBig <= 0n) return 0;
    const ms = Number(msBig);
    return Number.isSafeInteger(ms) && ms > 0 ? ms : 0;
  } catch {
    return 0;
  }
}

function readBaselineWpnToasts({ maxRows = 100, localAppData = process.env.LOCALAPPDATA } = {}) {
  if (process.platform !== 'win32') return [];
  const baseAppData = localAppData || path.join(os.homedir(), 'AppData', 'Local');
  const srcDb = path.join(baseAppData, 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
  if (!fs.existsSync(srcDb)) return [];

  let DatabaseSync;
  try {
    ({ DatabaseSync } = require('node:sqlite'));
  } catch {
    return [];
  }

  const tmpBase = path.join(
    os.tmpdir(),
    `bedo_wpn_base_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.db`
  );
  let db = null;
  try {
    fs.copyFileSync(srcDb, tmpBase);
    for (const ext of ['-wal', '-shm']) {
      if (fs.existsSync(srcDb + ext)) {
        try { fs.copyFileSync(srcDb + ext, tmpBase + ext); } catch {}
      }
    }
    db = new DatabaseSync(tmpBase, { readOnly: true });
    const stmt = db.prepare(
      `SELECT n.Id, n.Payload, n.ArrivalTime, h.PrimaryId
       FROM Notification n
       JOIN NotificationHandler h ON n.HandlerId = h.RecordId
       WHERE n.Type = 'toast' AND n.Payload IS NOT NULL
       ORDER BY n.Id DESC
       LIMIT ?`
    );
    if (typeof stmt.setReadBigInts === 'function') {
      stmt.setReadBigInts(true);
    }
    const rows = stmt.all(Math.max(1, Math.min(500, Number(maxRows) || 100)));
    return rows.map((r) => {
      let xml = '';
      if (r?.Payload) {
        if (typeof r.Payload === 'string') {
          xml = r.Payload;
        } else if (Buffer.isBuffer(r.Payload) || r.Payload instanceof Uint8Array) {
          xml = Buffer.from(r.Payload).toString('utf8');
        } else {
          xml = String(r.Payload);
        }
      }
      const parsed = parseToastPayloadXml(xml);
      const { title, body } = extractToastTextFromXml(xml);
      return {
        id: String(r?.Id ?? ''),
        appId: String(r?.PrimaryId || ''),
        title,
        body,
        toastLaunch: parsed.launch || '',
        createdAt: filetimeToUnixMs(r?.ArrivalTime),
      };
    });
  } catch {
    return [];
  } finally {
    try { db?.close(); } catch {}
    for (const ext of ['', '-wal', '-shm', '-journal']) {
      try {
        if (fs.existsSync(tmpBase + ext)) fs.unlinkSync(tmpBase + ext);
      } catch {}
    }
  }
}

function writeFileAtomicSync(targetPath, content) {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function pruneTimestampMap(map, nowMs, ttlMs, maxEntries) {
  const entries = [];
  for (const [key, rawTs] of Object.entries(map)) {
    const ts = Number(rawTs);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    if (nowMs - ts >= ttlMs) continue;
    entries.push([key, ts]);
  }
  if (entries.length > maxEntries) {
    entries.sort((a, b) => b[1] - a[1]);
    entries.length = maxEntries;
  }
  const next = {};
  for (const [key, ts] of entries) {
    next[key] = ts;
  }
  return next;
}

function sanitizeLoadedMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const ts = Number(v);
    if (typeof k === 'string' && k && Number.isFinite(ts) && ts > 0) {
      out[k] = ts;
    }
  }
  return out;
}

function createNotificationDedupeGuard(options = {}) {
  const stateFilePath = options.stateFilePath || '';
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const maxAgeMs = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 90_000;
  const idTtlMs = Number.isFinite(options.idTtlMs) ? options.idTtlMs : 72 * 60 * 60 * 1000;
  const messageKeyTtlMs = Number.isFinite(options.messageKeyTtlMs)
    ? options.messageKeyTtlMs
    : 72 * 60 * 60 * 1000;
  const whatsappSubstantialContentTtlMs = Number.isFinite(options.whatsappSubstantialContentTtlMs)
    ? options.whatsappSubstantialContentTtlMs
    : 6 * 60 * 60 * 1000;
  const whatsappShortBurstTtlMs = Number.isFinite(options.whatsappShortBurstTtlMs)
    ? options.whatsappShortBurstTtlMs
    : 15_000;
  const defaultBurstTtlMs = Number.isFinite(options.defaultBurstTtlMs)
    ? options.defaultBurstTtlMs
    : 5_000;
  const maxEntriesPerBucket = Number.isFinite(options.maxEntriesPerBucket)
    ? options.maxEntriesPerBucket
    : 600;
  const persistDelayMs = Number.isFinite(options.persistDelayMs) ? options.persistDelayMs : 1500;

  let seenIds = {};
  let seenMessageKeys = {};
  let seenContent = {};
  let dirty = false;
  let persistTimer = null;

  function loadState() {
    if (!stateFilePath) return;
    try {
      if (!fs.existsSync(stateFilePath)) return;
      const parsed = JSON.parse(fs.readFileSync(stateFilePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      if (parsed.version !== SCHEMA_VERSION) return;
      const nowMs = now();
      seenIds = pruneTimestampMap(sanitizeLoadedMap(parsed.seenIds), nowMs, idTtlMs, maxEntriesPerBucket);
      seenMessageKeys = pruneTimestampMap(
        sanitizeLoadedMap(parsed.seenMessageKeys),
        nowMs,
        messageKeyTtlMs,
        maxEntriesPerBucket
      );
      seenContent = pruneTimestampMap(
        sanitizeLoadedMap(parsed.seenContent),
        nowMs,
        whatsappSubstantialContentTtlMs,
        maxEntriesPerBucket
      );
    } catch {
      seenIds = {};
      seenMessageKeys = {};
      seenContent = {};
    }
  }

  function pruneAll(nowMs) {
    seenIds = pruneTimestampMap(seenIds, nowMs, idTtlMs, maxEntriesPerBucket);
    seenMessageKeys = pruneTimestampMap(seenMessageKeys, nowMs, messageKeyTtlMs, maxEntriesPerBucket);
    seenContent = pruneTimestampMap(
      seenContent,
      nowMs,
      whatsappSubstantialContentTtlMs,
      maxEntriesPerBucket
    );
  }

  function writeStateNow() {
    if (!stateFilePath || !dirty) return;
    try {
      const nowMs = now();
      pruneAll(nowMs);
      const payload = JSON.stringify({
        version: SCHEMA_VERSION,
        updatedAt: nowMs,
        seenIds,
        seenMessageKeys,
        seenContent,
      });
      writeFileAtomicSync(stateFilePath, payload);
      dirty = false;
    } catch {}
  }

  function schedulePersist() {
    dirty = true;
    if (!stateFilePath || persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      writeStateNow();
    }, persistDelayMs);
    if (typeof persistTimer.unref === 'function') {
      persistTimer.unref();
    }
  }

  function buildIdKey({ id = '', app = '', appId = '' } = {}) {
    const cleanId = String(id ?? '').trim();
    if (!cleanId) return '';
    const normAppId = normalizeNotificationText(appId || app) || 'win';
    return `${hashHex(normAppId, 12)}:${cleanId}`;
  }

  loadState();

  function isObviouslyStaleOrDuplicateId({ id = '', app = '', appId = '', createdAt = 0 } = {}) {
    const nowMs = now();
    const numericCreatedAt = Number(createdAt) || 0;
    if (Number.isFinite(numericCreatedAt) && numericCreatedAt > 0 && nowMs - numericCreatedAt > maxAgeMs) {
      return { blocked: true, reason: 'stale-creation-time', ageMs: nowMs - numericCreatedAt };
    }
    const idKey = buildIdKey({ id, app, appId });
    if (idKey && Object.prototype.hasOwnProperty.call(seenIds, idKey)) {
      if (nowMs - seenIds[idKey] < idTtlMs) {
        return { blocked: true, reason: 'duplicate-id' };
      }
    }
    return { blocked: false, reason: '' };
  }

  function evaluate({
    id = '',
    app = '',
    appId = '',
    title = '',
    body = '',
    createdAt = 0,
    toastLaunch = '',
    notificationKind = '',
  } = {}) {
    const nowMs = now();
    const idKey = buildIdKey({ id, app, appId });
    const rawMsgKey = extractNotificationMessageKey({ app, appId, toastLaunch });
    const msgKeyHash = rawMsgKey ? hashHex(rawMsgKey, 32) : '';
    const rawContentKey = buildContentFingerprint({ app, appId, title, body });
    const contentKeyHash = rawContentKey ? hashHex(rawContentKey, 32) : '';
    const isWhatsApp = isWhatsAppNotification({ app, appId });
    const isCall = isCallLikeNotification({ notificationKind, title, body });
    const numericCreatedAt = Number(createdAt) || 0;

    let changed = false;
    const markSeenId = () => {
      if (idKey) {
        seenIds[idKey] = nowMs;
        changed = true;
      }
    };
    const markSeenMsgKey = () => {
      if (msgKeyHash) {
        seenMessageKeys[msgKeyHash] = nowMs;
        changed = true;
      }
    };
    const finishBlocked = (result) => {
      if (changed) {
        pruneAll(nowMs);
        schedulePersist();
      }
      return result;
    };

    // Check 1: Stale CreationTime
    if (Number.isFinite(numericCreatedAt) && numericCreatedAt > 0 && nowMs - numericCreatedAt > maxAgeMs) {
      markSeenId();
      markSeenMsgKey();
      return finishBlocked({
        allow: false,
        reason: 'stale-creation-time',
        ageMs: nowMs - numericCreatedAt,
      });
    }

    // Check 2: Duplicate notification ID
    if (idKey && Object.prototype.hasOwnProperty.call(seenIds, idKey) && nowMs - seenIds[idKey] < idTtlMs) {
      markSeenMsgKey();
      return finishBlocked({ allow: false, reason: 'duplicate-id' });
    }

    // Check 3: Duplicate explicit per-message key (e.g. WhatsApp stanza key)
    if (msgKeyHash) {
      if (
        Object.prototype.hasOwnProperty.call(seenMessageKeys, msgKeyHash) &&
        nowMs - seenMessageKeys[msgKeyHash] < messageKeyTtlMs
      ) {
        markSeenId();
        return finishBlocked({ allow: false, reason: 'duplicate-message-key' });
      }
    } else if (contentKeyHash && Object.prototype.hasOwnProperty.call(seenContent, contentKeyHash)) {
      // Check 4: Fallback content dedupe ONLY when no explicit message key is available
      const contentTtl = isCall
        ? defaultBurstTtlMs
        : isWhatsApp
          ? isSubstantialMessageBody(body)
            ? whatsappSubstantialContentTtlMs
            : whatsappShortBurstTtlMs
          : defaultBurstTtlMs;
      if (nowMs - seenContent[contentKeyHash] < contentTtl) {
        markSeenId();
        return finishBlocked({ allow: false, reason: 'duplicate-content' });
      }
    }

    // Allow and record
    markSeenId();
    markSeenMsgKey();
    if (contentKeyHash) {
      seenContent[contentKeyHash] = nowMs;
      changed = true;
    }
    if (changed) {
      pruneAll(nowMs);
      schedulePersist();
    }
    return { allow: true, reason: 'ok' };
  }

  function rememberLateMetadata({ id = '', app = '', appId = '', toastLaunch = '' } = {}) {
    const nowMs = now();
    let changed = false;
    const rawMsgKey = extractNotificationMessageKey({ app, appId, toastLaunch });
    if (rawMsgKey) {
      seenMessageKeys[hashHex(rawMsgKey, 32)] = nowMs;
      changed = true;
    }
    const idKey = buildIdKey({ id, app, appId });
    if (idKey && !Object.prototype.hasOwnProperty.call(seenIds, idKey)) {
      seenIds[idKey] = nowMs;
      changed = true;
    }
    if (changed) {
      pruneAll(nowMs);
      schedulePersist();
    }
  }

  function seedBaseline(rows = [], { minAgeMs = 5_000 } = {}) {
    if (!Array.isArray(rows) || rows.length === 0) return { seededCount: 0 };
    const nowMs = now();
    let seededCount = 0;

    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const createdAt = Number(row.createdAt) || 0;
      if (!(Number.isFinite(createdAt) && createdAt > 0 && nowMs - createdAt >= minAgeMs)) {
        continue;
      }
      const idKey = buildIdKey({ id: row.id, app: row.app || '', appId: row.appId || '' });
      if (idKey) {
        seenIds[idKey] = nowMs;
      }
      const rawMsgKey = extractNotificationMessageKey({
        app: row.app || '',
        appId: row.appId || '',
        toastLaunch: row.toastLaunch || '',
      });
      if (rawMsgKey) {
        seenMessageKeys[hashHex(rawMsgKey, 32)] = nowMs;
      }
      const rawContentKey = buildContentFingerprint({
        app: row.app || '',
        appId: row.appId || '',
        title: row.title || '',
        body: row.body || '',
      });
      if (rawContentKey && nowMs - createdAt < whatsappSubstantialContentTtlMs) {
        seenContent[hashHex(rawContentKey, 32)] = Math.min(nowMs, createdAt);
      }
      seededCount += 1;
    }

    if (seededCount > 0) {
      pruneAll(nowMs);
      schedulePersist();
    }
    return { seededCount };
  }

  function flush() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    writeStateNow();
  }

  function getStats() {
    return {
      seenIds: Object.keys(seenIds).length,
      seenMessageKeys: Object.keys(seenMessageKeys).length,
      seenContent: Object.keys(seenContent).length,
    };
  }

  return {
    isObviouslyStaleOrDuplicateId,
    evaluate,
    rememberLateMetadata,
    seedBaseline,
    flush,
    getStats,
  };
}

module.exports = {
  isWhatsAppNotification,
  isCallLikeNotification,
  normalizeNotificationText,
  extractNotificationMessageKey,
  buildContentFingerprint,
  isSubstantialMessageBody,
  extractToastTextFromXml,
  filetimeToUnixMs,
  readBaselineWpnToasts,
  createNotificationDedupeGuard,
};
