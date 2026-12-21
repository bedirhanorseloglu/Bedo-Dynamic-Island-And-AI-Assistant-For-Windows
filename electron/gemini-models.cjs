const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const DEFAULT_GEMINI_FALLBACK_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

const PREFERRED_FAST_GEMINI = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

const DEFAULT_GEMINI_AUDIO_TRANSCRIPTION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

const _EXCLUDED_GEMINI_TAGS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'audio',
  'robotics',
  'aqa',
  'live',
  'learnlm',
  'gemma',
  'thinking',
  'pro',
  'ultra',
  'carbon',
  'argon',
  'image',
  'computer',
  'native',
  'dialog',
  'transcribe',
  'translate',
  'banana',
  'lyria',
  'omni',
  'customtools',
];

const _AUTH_ERROR_PHRASES = [
  'api_key_invalid',
  'invalid api key',
  'api key not found',
  'permission_denied',
  'permission denied',
  'unauthenticated',
  'unauthorized',
];

const _UNAVAILABLE_ERROR_PHRASES = [
  '404',
  'notfound',
  'not_found',
  'not found',
  'no longer available',
  'not supported for generatecontent',
  'model_not_found',
];

function parseGeminiVersionTuple(modelId) {
  const stripped = String(modelId || '').replace(/[-_]?20\d{2}(?:[-_]?\d{2}){1,2}\b/g, '');
  const matches = stripped.match(/\d+/g);
  return matches ? matches.slice(0, 3).map((n) => Number(n)) : [0];
}

function compareGeminiVersionTuples(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const da = a[i] || 0;
    const db = b[i] || 0;
    if (da !== db) return db - da;
  }
  return 0;
}

function rankGeminiModels(rawModels) {
  if (!Array.isArray(rawModels) || rawModels.length === 0) {
    return [...DEFAULT_GEMINI_FALLBACK_CHAIN];
  }

  const discovered = [];
  for (const raw of rawModels) {
    let rawName = '';
    if (typeof raw === 'string') {
      rawName = raw;
    } else if (raw && typeof raw === 'object') {
      const methods = Array.isArray(raw.supportedGenerationMethods) ? raw.supportedGenerationMethods : [];
      if (
        methods.length > 0 &&
        !methods.some((x) => String(x || '').toLowerCase().includes('generatecontent'))
      ) {
        continue;
      }
      rawName = raw.name || raw.id || '';
    }

    const id = String(rawName).replace(/^models\//, '').trim();
    const low = id.toLowerCase();
    if (!low.startsWith('gemini-')) continue;
    if (low.includes('exp')) continue;
    if (_EXCLUDED_GEMINI_TAGS.some((bad) => low.includes(bad))) continue;

    const ver = parseGeminiVersionTuple(low);
    const major = ver[0] || 0;
    const minor = ver[1] || 0;
    const isLatestAlias = major === 0 && low.includes('-latest');
    if (!isLatestAlias) {
      if (major === 1 || (major === 2 && minor < 5)) continue;
      if (major === 0) continue;
    }

    const stable = low.includes('preview') ? 0 : 1;
    const tier = low.includes('hydrogen')
      ? 6
      : low.includes('flash') && !low.includes('lite')
        ? 5
        : low.includes('flash-lite')
          ? 4
          : low.includes('neon')
            ? 3
            : 2;
    discovered.push({ id, ver, tier, stable });
  }

  if (discovered.length === 0) {
    return [...DEFAULT_GEMINI_FALLBACK_CHAIN];
  }

  discovered.sort(
    (x, y) =>
      (y.stable - x.stable) ||
      compareGeminiVersionTuples(x.ver, y.ver) ||
      (y.tier - x.tier)
  );

  const availableSet = new Set(discovered.map((c) => c.id));
  const preferred = PREFERRED_FAST_GEMINI.filter((id) => availableSet.has(id));
  const preferredSet = new Set(preferred);
  const remainingDiscovered = discovered.filter((c) => !preferredSet.has(c.id)).map((c) => c.id);

  return [
    ...new Set([
      ...preferred,
      ...remainingDiscovered,
      ...DEFAULT_GEMINI_FALLBACK_CHAIN,
    ]),
  ];
}

function _extractStatusAndText(statusOrErr, bodyText = '') {
  let status = null;
  const parts = [];

  if (typeof statusOrErr === 'number' && Number.isFinite(statusOrErr)) {
    status = statusOrErr;
  } else if (typeof statusOrErr === 'string') {
    parts.push(statusOrErr);
  } else if (statusOrErr && typeof statusOrErr === 'object') {
    for (const rawStatus of [statusOrErr.statusCode, statusOrErr.code, statusOrErr.status]) {
      if (typeof rawStatus === 'number' && Number.isFinite(rawStatus)) {
        status = rawStatus;
        break;
      }
      if (typeof rawStatus === 'string' && /^\d{3}$/.test(rawStatus.trim())) {
        status = Number(rawStatus.trim());
        break;
      }
    }
    if (typeof statusOrErr.status === 'string') parts.push(statusOrErr.status);
    if (typeof statusOrErr.code === 'string') parts.push(statusOrErr.code);
    if (statusOrErr.message) parts.push(String(statusOrErr.message));
    if (statusOrErr.statusText) parts.push(String(statusOrErr.statusText));
    if (statusOrErr.text) parts.push(String(statusOrErr.text));
    if (statusOrErr.errRaw) parts.push(String(statusOrErr.errRaw));
    if (statusOrErr.body) parts.push(String(statusOrErr.body));
    if (statusOrErr.errJson && typeof statusOrErr.errJson === 'object') {
      const errObj = statusOrErr.errJson.error || statusOrErr.errJson;
      if (typeof errObj?.code === 'number' && status === null) status = errObj.code;
      if (errObj?.status) parts.push(String(errObj.status));
      if (errObj?.message) parts.push(String(errObj.message));
    }
  }

  if (bodyText) parts.push(String(bodyText));
  return {
    status,
    combined: parts.join(' ').toLowerCase(),
  };
}

function isGeminiAuthError(statusOrErr, bodyText = '') {
  const { status, combined } = _extractStatusAndText(statusOrErr, bodyText);
  if (status === 401 || status === 403) return true;
  if (/\b(?:401|403)\b/.test(combined)) return true;
  return _AUTH_ERROR_PHRASES.some((phrase) => combined.includes(phrase));
}

function isGeminiModelUnavailableError(statusOrErr, bodyText = '') {
  if (isGeminiAuthError(statusOrErr, bodyText)) return false;
  const { status, combined } = _extractStatusAndText(statusOrErr, bodyText);
  if (status === 404) return true;
  return _UNAVAILABLE_ERROR_PHRASES.some((phrase) => combined.includes(phrase));
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_FALLBACK_CHAIN,
  PREFERRED_FAST_GEMINI,
  DEFAULT_GEMINI_AUDIO_TRANSCRIPTION_MODELS,
  parseGeminiVersionTuple,
  compareGeminiVersionTuples,
  rankGeminiModels,
  isGeminiAuthError,
  isGeminiModelUnavailableError,
};
