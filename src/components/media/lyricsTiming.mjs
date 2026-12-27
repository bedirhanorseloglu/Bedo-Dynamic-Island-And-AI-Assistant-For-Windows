/**
 * Pure latency-compensated media position and karaoke lyrics timing utilities.
 * Importable in both React renderer and Node unit tests.
 */

// Slight vocal anticipation (+120ms) so the Apple Music vertical spring glide
// lands right as the singer hits the first syllable instead of lagging behind.
export const LYRIC_LEAD_SEC = 0.12;
export const LYRIC_INTRO_DOTS = '• • •';
export const LYRIC_INSTRUMENTAL_NOTES = '♪ ♪ ♪';
export const LYRIC_OFFSET_STEP_SEC = 0.5;
export const LYRIC_OFFSET_MIN_SEC = -15;
export const LYRIC_OFFSET_MAX_SEC = 15;
export const LYRIC_OFFSETS_STORAGE_KEY = 'bedo.lyricsOffsets.v1';

/**
 * Computes the latency-compensated current playback position in seconds
 * using the authoritative `positionUpdatedAt` timestamp from SMTC / optimistic actions.
 */
export function resolveMediaPosition(media, nowMs = Date.now()) {
  if (!media || !media.hasSession) return 0;
  const rawPos = Number(media.position);
  const basePos = Number.isFinite(rawPos) ? Math.max(0, rawPos) : 0;
  const rawDur = Number(media.duration);
  const duration = Number.isFinite(rawDur) ? Math.max(0, rawDur) : 0;

  if (!media.isPlaying) {
    return duration > 0 ? Math.min(duration, basePos) : basePos;
  }

  const anchorMs = Number(media.positionUpdatedAt);
  const elapsed =
    Number.isFinite(anchorMs) && anchorMs > 0
      ? Math.max(0, Math.min(3600, (nowMs - anchorMs) / 1000))
      : 0;
  const est = basePos + elapsed;
  return duration > 0 ? Math.min(duration, est) : est;
}

/**
 * Returns the active lyric index:
 *   -1: no lyrics available
 *   -2: intro (before first line timestamp)
 *   >=0: active lyric line index
 */
export function computeLyricIndex(
  list,
  posSec,
  { leadSec = LYRIC_LEAD_SEC, offsetSec = 0 } = {}
) {
  if (!Array.isArray(list) || list.length === 0) return -1;
  const effectivePos = Math.max(0, (Number(posSec) || 0) + leadSec + offsetSec);
  const firstTime = Number(list[0]?.time) || 0;
  if (firstTime > 0 && effectivePos < firstTime) return -2;

  let lo = 0;
  let hi = list.length - 1;
  let idx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (effectivePos >= (Number(list[mid]?.time) || 0)) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

/**
 * Computes milliseconds until the next lyric transition, or null if no further transition exists.
 */
export function computeNextLyricDelayMs(
  list,
  activeIndex,
  posSec,
  { leadSec = LYRIC_LEAD_SEC, offsetSec = 0 } = {}
) {
  if (!Array.isArray(list) || list.length === 0) return null;
  let targetTime = null;
  if (activeIndex === -2) {
    targetTime = Math.max(0, Number(list[0]?.time) || 0);
  } else if (activeIndex >= 0 && activeIndex + 1 < list.length) {
    targetTime = Number(list[activeIndex + 1]?.time);
  }
  if (targetTime === null || !Number.isFinite(targetTime)) return null;
  const effectivePos = Math.max(0, (Number(posSec) || 0) + leadSec + offsetSec);
  return Math.max(16, Math.round((targetTime - effectivePos) * 1000));
}

export function clampLyricOffset(sec) {
  const num = Number(sec);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num * 10) / 10;
  const clamped = Math.max(LYRIC_OFFSET_MIN_SEC, Math.min(LYRIC_OFFSET_MAX_SEC, rounded));
  return Object.is(clamped, -0) ? 0 : clamped;
}

export function buildLyricsOffsetKey(title, artist) {
  const t = String(title || '').trim().toLowerCase();
  const a = String(artist || '').trim().toLowerCase();
  if (!t && !a) return '';
  return `${a}__${t}`;
}

export function readLyricsOffsetMap(storage) {
  if (!storage || typeof storage.getItem !== 'function') return {};
  try {
    const raw = storage.getItem(LYRIC_OFFSETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLyricsOffset(storage, key, offsetSec, maxEntries = 100) {
  if (!key || !storage || typeof storage.setItem !== 'function') return {};
  const map = readLyricsOffsetMap(storage);
  const nextVal = clampLyricOffset(offsetSec);
  if (Object.prototype.hasOwnProperty.call(map, key)) {
    delete map[key];
  }
  if (nextVal !== 0) {
    map[key] = nextVal;
  }
  const keys = Object.keys(map);
  while (keys.length > maxEntries) {
    const oldest = keys.shift();
    delete map[oldest];
  }
  try {
    storage.setItem(LYRIC_OFFSETS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
  return map;
}

export function formatLyricOffset(offsetSec) {
  const val = clampLyricOffset(offsetSec);
  if (val === 0) return '0.0s';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}s`;
}

/**
 * Resolves the active lyric index and display strings for both the expanded
 * Apple Music stage (which shows animated intro dots + upcoming line from 0:00)
 * and the compact notch bar (which keeps the track title during the intro).
 */
export function resolveSyncedLyricsFrame(
  list,
  posSec,
  {
    title = '',
    artist = '',
    fallbackTitle = '',
    lyricsEnabled = true,
    leadSec = LYRIC_LEAD_SEC,
    offsetSec = 0,
    precomputedIndex = undefined,
  } = {}
) {
  const hasList = Array.isArray(list) && list.length > 0;
  if (!lyricsEnabled || !hasList) {
    return {
      hasAvailableLyrics: hasList,
      hasSyncedLyrics: false,
      activeIndex: hasList ? computeLyricIndex(list, posSec, { leadSec, offsetSec }) : -1,
      isIntro: false,
      primaryLine: title || fallbackTitle,
      secondaryLine: artist || '',
      stagePrimaryLine: title || fallbackTitle,
      stageSecondaryLine: artist || '',
    };
  }

  const rawIdx =
    typeof precomputedIndex === 'number' && precomputedIndex < list.length && precomputedIndex !== -1
      ? precomputedIndex
      : computeLyricIndex(list, posSec, { leadSec, offsetSec });

  if (rawIdx === -2) {
    const upcomingFirst = String(list[0]?.text || '').trim();
    return {
      hasAvailableLyrics: true,
      hasSyncedLyrics: true,
      activeIndex: -2,
      isIntro: true,
      primaryLine: title || LYRIC_INTRO_DOTS,
      secondaryLine: upcomingFirst,
      stagePrimaryLine: LYRIC_INTRO_DOTS,
      stageSecondaryLine: upcomingFirst,
    };
  }

  const idx = Math.max(0, Math.min(list.length - 1, rawIdx));
  const currText = String(list[idx]?.text || '').trim();
  const nextText = String(list[idx + 1]?.text || '').trim();
  const lineText = currText || LYRIC_INSTRUMENTAL_NOTES;

  return {
    hasAvailableLyrics: true,
    hasSyncedLyrics: true,
    activeIndex: idx,
    isIntro: false,
    primaryLine: lineText,
    secondaryLine: nextText,
    stagePrimaryLine: lineText,
    stageSecondaryLine: nextText,
  };
}
