'use strict';

const DEFAULT_APTABASE_APP_KEY = 'A-EU-0545016349';
const DAILY_HEARTBEAT_MS = 24 * 60 * 60 * 1000;
const MAX_PROP_STRING_LENGTH = 80;

function parseSemverParts(version) {
  const clean = String(version || '').trim().replace(/^v/i, '').split('-')[0];
  if (!clean) return null;
  const parts = clean.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function compareSemver(a, b) {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function detectVersionTransition(previousVersion, currentVersion) {
  const prev = String(previousVersion || '').trim();
  const curr = String(currentVersion || '').trim();
  if (!prev || !curr || prev === curr) {
    return { isUpgrade: false, fromVersion: prev, toVersion: curr };
  }
  const isUpgrade = compareSemver(curr, prev) > 0;
  return { isUpgrade, fromVersion: prev, toVersion: curr };
}

function sanitizeProps(props) {
  if (!props || typeof props !== 'object') return undefined;
  const clean = {};
  let hasKeys = false;
  for (const [rawKey, value] of Object.entries(props)) {
    const key = String(rawKey || '').trim();
    if (!key) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) continue;
      clean[key] = trimmed.slice(0, MAX_PROP_STRING_LENGTH);
      hasKeys = true;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
      hasKeys = true;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
      hasKeys = true;
    }
  }
  return hasKeys ? clean : undefined;
}

function isLocalDevRuntime({ defaultApp = process.defaultApp, env = process.env } = {}) {
  if (String(env?.BEDO_TELEMETRY_ALLOW_DEV || '').trim() === '1') {
    return false;
  }
  return Boolean(defaultApp);
}

function loadDefaultAptabaseSdk() {
  try {
    return require('@aptabase/electron/main');
  } catch (err) {
    console.warn('[Telemetry] @aptabase/electron/main unavailable:', err?.message || err);
    return null;
  }
}

function createTelemetryService(options = {}) {
  const appKey = String(options.appKey ?? process.env.BEDO_APTABASE_KEY ?? DEFAULT_APTABASE_APP_KEY).trim();
  const sdkLoader = typeof options.sdkLoader === 'function' ? options.sdkLoader : loadDefaultAptabaseSdk;
  let sdk = options.sdk || null;
  const getEnabled = typeof options.getEnabled === 'function' ? options.getEnabled : () => true;
  const isDevRuntime = typeof options.isDevRuntime === 'function'
    ? options.isDevRuntime
    : typeof options.isDevRuntime === 'boolean'
      ? () => options.isDevRuntime
      : () => isLocalDevRuntime();
  const getVersion = typeof options.getVersion === 'function' ? options.getVersion : () => '';
  const getLanguage = typeof options.getLanguage === 'function' ? options.getLanguage : () => '';
  const setIntervalFn = typeof options.setIntervalFn === 'function' ? options.setIntervalFn : setInterval;
  const clearIntervalFn = typeof options.clearIntervalFn === 'function' ? options.clearIntervalFn : clearInterval;
  const heartbeatMs = Number.isFinite(options.heartbeatMs) && options.heartbeatMs > 0
    ? options.heartbeatMs
    : DAILY_HEARTBEAT_MS;

  let initialized = false;
  let heartbeatTimer = null;

  function ensureSdk() {
    if (!sdk) sdk = sdkLoader();
    return sdk;
  }

  function initEarly() {
    if (initialized || !appKey || isDevRuntime()) return false;
    const client = ensureSdk();
    if (!client || typeof client.initialize !== 'function') return false;
    try {
      const maybePromise = client.initialize(appKey);
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch((err) => {
          console.warn('[Telemetry] Aptabase init failed:', err?.message || err);
        });
      }
      initialized = true;
      return true;
    } catch (err) {
      console.warn('[Telemetry] Aptabase init error:', err?.message || err);
      return false;
    }
  }

  function track(eventName, props) {
    const name = String(eventName || '').trim();
    if (!name || !initialized || isDevRuntime()) return false;
    try {
      if (!getEnabled()) return false;
    } catch {
      return false;
    }
    const client = ensureSdk();
    if (!client || typeof client.trackEvent !== 'function') return false;
    try {
      const cleanProps = sanitizeProps(props);
      const result = cleanProps ? client.trackEvent(name, cleanProps) : client.trackEvent(name);
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  function startDailyHeartbeat() {
    if (!initialized || heartbeatTimer) return;
    heartbeatTimer = setIntervalFn(() => {
      track('daily_active', { language: getLanguage() });
    }, heartbeatMs);
    if (heartbeatTimer && typeof heartbeatTimer.unref === 'function') {
      heartbeatTimer.unref();
    }
  }

  function trackStartup({ previousVersion = '', language = '' } = {}) {
    const currentVersion = String(getVersion() || '').trim();
    const resolvedLang = String(language || getLanguage() || '').trim();
    track('app_started', { language: resolvedLang });

    const transition = detectVersionTransition(previousVersion, currentVersion);
    if (transition.isUpgrade) {
      track('update_installed', {
        from_version: transition.fromVersion,
        to_version: transition.toVersion,
      });
    }

    startDailyHeartbeat();
    return { currentVersion, upgraded: transition.isUpgrade };
  }

  function trackUpdateAvailable(toVersion) {
    return track('update_available', {
      from_version: String(getVersion() || '').trim(),
      to_version: String(toVersion || '').trim(),
    });
  }

  function trackUpdateDownloaded(toVersion) {
    return track('update_downloaded', {
      from_version: String(getVersion() || '').trim(),
      to_version: String(toVersion || '').trim(),
    });
  }

  function trackOnboardingCompleted(language = '') {
    return track('onboarding_completed', {
      language: String(language || getLanguage() || '').trim(),
    });
  }

  function dispose() {
    if (heartbeatTimer) {
      clearIntervalFn(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  return {
    initEarly,
    track,
    trackStartup,
    trackUpdateAvailable,
    trackUpdateDownloaded,
    trackOnboardingCompleted,
    dispose,
  };
}

module.exports = {
  DEFAULT_APTABASE_APP_KEY,
  DAILY_HEARTBEAT_MS,
  isLocalDevRuntime,
  parseSemverParts,
  compareSemver,
  detectVersionTransition,
  sanitizeProps,
  createTelemetryService,
};
