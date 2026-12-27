'use strict';

const STALE_SMTC_WINDOW_MS = 2500;
const SKIP_FOLLOWUP_WINDOW_MS = 2200;
const METADATA_HYDRATION_WINDOW_MS = 2500;
const PAUSED_TRACK_SIG_TTL_MS = 30 * 60 * 1000;
const SUPPRESSED_SIG_TTL_MS = 20_000;

function normalizePart(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeTrackCoverKey(sourceApp, artist, title) {
  const cleanTitle = normalizePart(title);
  if (!cleanTitle) return '';
  const cleanSource = normalizePart(sourceApp);
  const cleanArtist = normalizePart(artist);
  return `${cleanSource}__${cleanArtist}__${cleanTitle}`;
}

function computeDataUrlSignature(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return '';
  }
  const len = dataUrl.length;
  const commaIdx = dataUrl.indexOf(',');
  const payloadStart = commaIdx >= 0 ? commaIdx + 1 : 0;
  const payloadLen = len - payloadStart;
  if (payloadLen <= 0) return '';

  const head = dataUrl.slice(payloadStart, payloadStart + 32);
  const midStart = payloadStart + Math.max(0, Math.floor(payloadLen / 2) - 16);
  const mid = dataUrl.slice(midStart, midStart + 32);
  const tailStart = Math.max(payloadStart, len - 32);
  const tail = dataUrl.slice(tailStart, len);
  return `${payloadLen}:${head}:${mid}:${tail}`;
}

function isSameAlbumGroup(prevTrack, nextTrack) {
  const prevAlbum = normalizePart(prevTrack?.album);
  const nextAlbum = normalizePart(nextTrack?.album);
  if (!prevAlbum || !nextAlbum || prevAlbum !== nextAlbum) {
    return false;
  }
  const prevArtist = normalizePart(prevTrack?.artist);
  const nextArtist = normalizePart(nextTrack?.artist);
  if (prevArtist && nextArtist && prevArtist !== nextArtist) {
    return false;
  }
  return true;
}

function isRemoteCoverUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function isDataCoverUrl(url) {
  return typeof url === 'string' && url.startsWith('data:image/');
}

function hasForeignPausedOrSuppressedSignature({
  incomingSig = '',
  incomingTitle = '',
  suppressedSignatures = null,
  pausedTrackSignatures = null,
  nowMs = Date.now(),
} = {}) {
  if (!incomingSig) return false;

  if (suppressedSignatures) {
    if (suppressedSignatures instanceof Map) {
      const expiresAt = suppressedSignatures.get(incomingSig);
      if (typeof expiresAt === 'number' && expiresAt > nowMs) {
        return true;
      }
    } else if (suppressedSignatures instanceof Set) {
      if (suppressedSignatures.has(incomingSig)) {
        return true;
      }
    } else if (Array.isArray(suppressedSignatures)) {
      for (const entry of suppressedSignatures) {
        if (typeof entry === 'string' && entry === incomingSig) {
          return true;
        }
        if (entry && entry.sig === incomingSig && (typeof entry.expiresAt !== 'number' || entry.expiresAt > nowMs)) {
          return true;
        }
      }
    }
  }

  if (pausedTrackSignatures instanceof Map) {
    const entry = pausedTrackSignatures.get(incomingSig);
    if (entry && (typeof entry.expiresAt !== 'number' || entry.expiresAt > nowMs)) {
      const entryTitle = normalizePart(entry.title);
      const nextTitle = normalizePart(incomingTitle);
      if (entryTitle && nextTitle && entryTitle !== nextTitle) {
        return true;
      }
    }
  }

  return false;
}

function evaluateIncomingTrackCover({
  titleChanged = false,
  prevTrack = null,
  incoming = null,
  cachedCoverForTrack = '',
  currentCachedThumbnail = '',
  suppressedSignatures = null,
  pausedTrackSignatures = null,
  isBrowserSource = false,
  nowMs = Date.now(),
  trackChangedAtMs = 0,
} = {}) {
  const incomingThumb = typeof incoming?.thumbnail === 'string' ? incoming.thumbnail : '';
  const incomingIsDataUrl = isDataCoverUrl(incomingThumb);
  const incomingIsRemoteUrl = isRemoteCoverUrl(incomingThumb);
  const incomingValid = incomingIsDataUrl || incomingIsRemoteUrl;
  const incomingSig = incomingIsDataUrl ? computeDataUrlSignature(incomingThumb) : '';

  const elapsedSinceChange = trackChangedAtMs > 0 ? Math.max(0, nowMs - trackChangedAtMs) : 0;
  const inStaleWindow = titleChanged || elapsedSinceChange <= STALE_SMTC_WINDOW_MS;
  const matchesPrevSmtc = Boolean(
    incomingIsDataUrl &&
      prevTrack?.smtcSignature &&
      incomingSig &&
      incomingSig === prevTrack.smtcSignature &&
      inStaleWindow
  );
  const matchesForeignPausedTab = Boolean(
    incomingIsDataUrl &&
      incomingSig &&
      hasForeignPausedOrSuppressedSignature({
        incomingSig,
        incomingTitle: incoming?.title,
        suppressedSignatures,
        pausedTrackSignatures,
        nowMs,
      })
  );

  const sameAlbum = isSameAlbumGroup(prevTrack, incoming);
  const isStaleSmtc = (matchesPrevSmtc && !sameAlbum) || matchesForeignPausedTab;
  const isSameAlbumUnverified = matchesPrevSmtc && sameAlbum && titleChanged;
  const isBrowserUnverified = Boolean(
    isBrowserSource && titleChanged && incomingIsDataUrl && !isStaleSmtc
  );

  const trackCachedIsRemote = isRemoteCoverUrl(cachedCoverForTrack);
  const currentIsRemote = isRemoteCoverUrl(currentCachedThumbnail);

  let thumbnail = '';
  if (!titleChanged && currentIsRemote) {
    thumbnail = currentCachedThumbnail;
  } else if (incomingValid && !isStaleSmtc) {
    if (trackCachedIsRemote && incomingIsDataUrl) {
      thumbnail = cachedCoverForTrack;
    } else {
      thumbnail = incomingThumb;
    }
  } else if (cachedCoverForTrack) {
    thumbnail = cachedCoverForTrack;
  } else if (!titleChanged && currentCachedThumbnail) {
    thumbnail = currentCachedThumbnail;
  } else {
    thumbnail = '';
  }

  const shouldCacheForTrack = Boolean(thumbnail && !isStaleSmtc);
  const shouldForceThumbRepoll = Boolean(
    isStaleSmtc || (!thumbnail && inStaleWindow)
  );
  const shouldVerifyOnce = Boolean(isSameAlbumUnverified || isBrowserUnverified);
  const shouldFetchFallback = Boolean(
    (!thumbnail || isStaleSmtc) && !isRemoteCoverUrl(thumbnail)
  );

  return {
    thumbnail,
    isStaleSmtc,
    shouldForceThumbRepoll,
    shouldVerifyOnce,
    shouldFetchFallback,
    shouldCacheForTrack,
    smtcSignature: isStaleSmtc ? '' : incomingSig,
  };
}

function shouldContinueSkipFollowupPoll({
  nowMs = Date.now(),
  lastSkipAt = 0,
  trackChangedSinceSkip = false,
  restartedSameTrack = false,
  hasValidThumbnail = false,
  staleSmtcSuspected = false,
} = {}) {
  if (!lastSkipAt || nowMs - lastSkipAt > SKIP_FOLLOWUP_WINDOW_MS) {
    return { repoll: false, delayMs: 0, forceThumbRefresh: false };
  }
  if (!trackChangedSinceSkip && !restartedSameTrack) {
    return { repoll: true, delayMs: 220, forceThumbRefresh: true };
  }
  if (!hasValidThumbnail || staleSmtcSuspected) {
    return { repoll: true, delayMs: 300, forceThumbRefresh: true };
  }
  return { repoll: false, delayMs: 0, forceThumbRefresh: false };
}

function isSameTrackMetadataHydration({
  prevTitle = '',
  prevArtist = '',
  nextTitle = '',
  nextArtist = '',
  nowMs = Date.now(),
  trackChangedAtMs = 0,
} = {}) {
  const pt = normalizePart(prevTitle);
  const nt = normalizePart(nextTitle);
  const pa = normalizePart(prevArtist);
  const na = normalizePart(nextArtist);
  if (!pt || !nt || pt !== nt || pa === na) {
    return false;
  }
  if (!pa || !na) {
    return true;
  }
  return trackChangedAtMs > 0 && Math.max(0, nowMs - trackChangedAtMs) <= METADATA_HYDRATION_WINDOW_MS;
}

/**
 * Allows upgrading low-res browser video thumbnails (e.g. 16:9 / 4:3 YouTube
 * SMTC previews under 320px) to the exact same video's HD YouTube thumbnail,
 * while never replacing square album art or non-browser music covers.
 */
function shouldUpgradeLowResVideoThumbnail({
  width = 0,
  height = 0,
  isBrowserSource = false,
  minDimensionThreshold = 320,
  minAspectRatio = 1.25,
} = {}) {
  if (!isBrowserSource) return false;
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w <= 0 || h <= 0) return false;
  const minSide = Math.min(w, h);
  if (minSide >= minDimensionThreshold) return false;
  return w / h >= minAspectRatio;
}

module.exports = {
  STALE_SMTC_WINDOW_MS,
  SKIP_FOLLOWUP_WINDOW_MS,
  METADATA_HYDRATION_WINDOW_MS,
  PAUSED_TRACK_SIG_TTL_MS,
  SUPPRESSED_SIG_TTL_MS,
  normalizeTrackCoverKey,
  computeDataUrlSignature,
  isSameAlbumGroup,
  isSameTrackMetadataHydration,
  shouldUpgradeLowResVideoThumbnail,
  hasForeignPausedOrSuppressedSignature,
  evaluateIncomingTrackCover,
  shouldContinueSkipFollowupPoll,
};
