import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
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
} = require('../electron/media-cover-policy.cjs');

const DATA_A = `data:image/jpeg;base64,${'A'.repeat(120)}`;
const DATA_B = `data:image/jpeg;base64,${'B'.repeat(120)}`;
const REMOTE_A = 'https://i.ytimg.com/vi/trackA/maxresdefault.jpg';
const REMOTE_B = 'https://i.ytimg.com/vi/trackB/maxresdefault.jpg';

test('normalizeTrackCoverKey normalizes whitespace/case and returns empty for blank title', () => {
  assert.equal(normalizeTrackCoverKey('Chrome', '  M83 ', 'Midnight  City'), 'chrome__m83__midnight city');
  assert.equal(normalizeTrackCoverKey('Chrome', 'M83', '   '), '');
});

test('computeDataUrlSignature is deterministic for data URLs and empty for remote URLs', () => {
  const sigA1 = computeDataUrlSignature(DATA_A);
  const sigA2 = computeDataUrlSignature(DATA_A);
  const sigB = computeDataUrlSignature(DATA_B);
  assert.ok(sigA1.length > 0);
  assert.equal(sigA1, sigA2);
  assert.notEqual(sigA1, sigB);
  assert.equal(computeDataUrlSignature(REMOTE_A), '');
  assert.equal(computeDataUrlSignature(''), '');
});

test('isSameAlbumGroup requires non-empty matching album and compatible artist', () => {
  assert.equal(
    isSameAlbumGroup(
      { artist: 'M83', album: 'Hurry Up' },
      { artist: 'm83', album: '  hurry up  ' }
    ),
    true
  );
  assert.equal(
    isSameAlbumGroup({ artist: 'M83', album: '' }, { artist: 'M83', album: '' }),
    false
  );
  assert.equal(
    isSameAlbumGroup(
      { artist: 'M83', album: 'Greatest Hits' },
      { artist: 'Other Artist', album: 'Greatest Hits' }
    ),
    false
  );
});

test('rejects stale SMTC cover bytes on track change with empty/different album and uses cachedCoverForTrack', () => {
  const prevSig = computeDataUrlSignature(DATA_A);
  const prevTrack = {
    title: 'Track A',
    artist: 'Artist A',
    album: '',
    smtcSignature: prevSig,
    thumbnail: REMOTE_A,
  };

  // Without a per-track cached cover, returns empty thumbnail and triggers fallback + forced repoll.
  const staleNoCache = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack,
    incoming: { title: 'Track B', artist: 'Artist B', album: '', thumbnail: DATA_A },
    cachedCoverForTrack: '',
    currentCachedThumbnail: '',
    nowMs: 5000,
    trackChangedAtMs: 5000,
  });
  assert.equal(staleNoCache.isStaleSmtc, true);
  assert.equal(staleNoCache.thumbnail, '');
  assert.equal(staleNoCache.shouldForceThumbRepoll, true);
  assert.equal(staleNoCache.shouldFetchFallback, true);
  assert.equal(staleNoCache.shouldCacheForTrack, false);
  assert.equal(staleNoCache.smtcSignature, '');

  // When returning via Prev and Track B already has a cached cover, shows it instantly.
  const staleWithCache = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack,
    incoming: { title: 'Track B', artist: 'Artist B', album: '', thumbnail: DATA_A },
    cachedCoverForTrack: REMOTE_B,
    currentCachedThumbnail: '',
    nowMs: 5000,
    trackChangedAtMs: 5000,
  });
  assert.equal(staleWithCache.isStaleSmtc, true);
  assert.equal(staleWithCache.thumbnail, REMOTE_B);
  assert.equal(staleWithCache.shouldForceThumbRepoll, true);
  assert.equal(staleWithCache.shouldCacheForTrack, false);
  assert.equal(staleWithCache.shouldFetchFallback, false);

  // Outside STALE_SMTC_WINDOW_MS, identical bytes are no longer treated as stale.
  const afterWindow = evaluateIncomingTrackCover({
    titleChanged: false,
    prevTrack,
    incoming: { title: 'Track B', artist: 'Artist B', album: '', thumbnail: DATA_A },
    cachedCoverForTrack: '',
    currentCachedThumbnail: '',
    nowMs: 5000 + STALE_SMTC_WINDOW_MS + 100,
    trackChangedAtMs: 5000,
  });
  assert.equal(afterWindow.isStaleSmtc, false);
  assert.equal(afterWindow.thumbnail, DATA_A);
});

test('same-album tracks accept shared SMTC cover immediately and request single silent verification', () => {
  const sig = computeDataUrlSignature(DATA_A);
  const decision = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack: { title: 'Intro', artist: 'M83', album: 'Hurry Up', smtcSignature: sig, thumbnail: DATA_A },
    incoming: { title: 'Midnight City', artist: 'M83', album: 'Hurry Up', thumbnail: DATA_A },
    cachedCoverForTrack: '',
    currentCachedThumbnail: '',
    nowMs: 2000,
    trackChangedAtMs: 2000,
  });
  assert.equal(decision.isStaleSmtc, false);
  assert.equal(decision.thumbnail, DATA_A);
  assert.equal(decision.shouldVerifyOnce, true);
  assert.equal(decision.shouldCacheForTrack, true);
});

test('preserves already-resolved HD remote cover over lower-priority data URL on same track', () => {
  const decision = evaluateIncomingTrackCover({
    titleChanged: false,
    prevTrack: null,
    incoming: { title: 'Track A', artist: 'Artist A', album: '', thumbnail: DATA_A },
    cachedCoverForTrack: REMOTE_A,
    currentCachedThumbnail: REMOTE_A,
    nowMs: 3000,
    trackChangedAtMs: 1000,
  });
  assert.equal(decision.thumbnail, REMOTE_A);
  assert.equal(decision.shouldFetchFallback, false);
});

test('valid non-stale SMTC cover never requests fallback replacement', () => {
  const decision = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack: {
      title: 'Track A',
      artist: 'Artist A',
      album: '',
      smtcSignature: computeDataUrlSignature(DATA_A),
      thumbnail: DATA_A,
    },
    incoming: { title: 'Track B', artist: 'Artist B', album: '', thumbnail: DATA_B },
    cachedCoverForTrack: '',
    currentCachedThumbnail: '',
    nowMs: 3000,
    trackChangedAtMs: 3000,
  });
  assert.equal(decision.isStaleSmtc, false);
  assert.equal(decision.thumbnail, DATA_B);
  assert.equal(decision.shouldFetchFallback, false);
  assert.equal(decision.shouldCacheForTrack, true);
});

test('shouldUpgradeLowResVideoThumbnail upgrades only low-res landscape browser video thumbnails', () => {
  // Low-res 16:9 / 4:3 YouTube video previews in browser -> upgrade to HD YouTube thumbnail
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 160, height: 90, isBrowserSource: true }), true);
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 120, height: 90, isBrowserSource: true }), true);
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 320, height: 180, isBrowserSource: true }), true);

  // Square album art (music) -> NEVER replace with fallback image
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 226, height: 226, isBrowserSource: true }), false);
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 160, height: 160, isBrowserSource: true }), false);
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 96, height: 96, isBrowserSource: true }), false);

  // Non-browser music apps -> NEVER replace
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 160, height: 90, isBrowserSource: false }), false);

  // Already-HD browser video thumbnail -> no redundant upgrade
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 1280, height: 720, isBrowserSource: true }), false);
  assert.equal(shouldUpgradeLowResVideoThumbnail({ width: 640, height: 360, isBrowserSource: true }), false);
});

test('shouldContinueSkipFollowupPoll handles track change, missing/stale thumb, restart, and expiry', () => {
  const base = 10_000;

  assert.deepEqual(
    shouldContinueSkipFollowupPoll({
      nowMs: base + 200,
      lastSkipAt: base,
      trackChangedSinceSkip: false,
      restartedSameTrack: false,
      hasValidThumbnail: true,
      staleSmtcSuspected: false,
    }),
    { repoll: true, delayMs: 220, forceThumbRefresh: true }
  );

  assert.deepEqual(
    shouldContinueSkipFollowupPoll({
      nowMs: base + 300,
      lastSkipAt: base,
      trackChangedSinceSkip: true,
      restartedSameTrack: false,
      hasValidThumbnail: false,
      staleSmtcSuspected: false,
    }),
    { repoll: true, delayMs: 300, forceThumbRefresh: true }
  );

  assert.deepEqual(
    shouldContinueSkipFollowupPoll({
      nowMs: base + 300,
      lastSkipAt: base,
      trackChangedSinceSkip: true,
      restartedSameTrack: false,
      hasValidThumbnail: true,
      staleSmtcSuspected: true,
    }),
    { repoll: true, delayMs: 300, forceThumbRefresh: true }
  );

  assert.deepEqual(
    shouldContinueSkipFollowupPoll({
      nowMs: base + 300,
      lastSkipAt: base,
      trackChangedSinceSkip: false,
      restartedSameTrack: true,
      hasValidThumbnail: true,
      staleSmtcSuspected: false,
    }),
    { repoll: false, delayMs: 0, forceThumbRefresh: false }
  );

  assert.deepEqual(
    shouldContinueSkipFollowupPoll({
      nowMs: base + SKIP_FOLLOWUP_WINDOW_MS + 10,
      lastSkipAt: base,
      trackChangedSinceSkip: false,
      restartedSameTrack: false,
      hasValidThumbnail: false,
      staleSmtcSuspected: true,
    }),
    { repoll: false, delayMs: 0, forceThumbRefresh: false }
  );
});

test('isSameTrackMetadataHydration detects two-phase Chromium artist hydration without false positives', () => {
  const base = 20_000;
  // Title updated first with old artist, real artist arrives 150ms later
  assert.equal(
    isSameTrackMetadataHydration({
      prevTitle: 'Midnight City',
      prevArtist: 'Old Channel',
      nextTitle: 'midnight  city',
      nextArtist: 'M83',
      nowMs: base + 150,
      trackChangedAtMs: base,
    }),
    true
  );

  // Empty artist filling in is always hydration
  assert.equal(
    isSameTrackMetadataHydration({
      prevTitle: 'Midnight City',
      prevArtist: '',
      nextTitle: 'Midnight City',
      nextArtist: 'M83',
      nowMs: base + METADATA_HYDRATION_WINDOW_MS + 5000,
      trackChangedAtMs: base,
    }),
    true
  );

  // Outside hydration window with two distinct non-empty artists -> real track change (e.g. cover version)
  assert.equal(
    isSameTrackMetadataHydration({
      prevTitle: 'Midnight City',
      prevArtist: 'M83',
      nextTitle: 'Midnight City',
      nextArtist: 'Acoustic Cover',
      nowMs: base + METADATA_HYDRATION_WINDOW_MS + 200,
      trackChangedAtMs: base,
    }),
    false
  );

  // Different titles -> never hydration
  assert.equal(
    isSameTrackMetadataHydration({
      prevTitle: 'Midnight City',
      prevArtist: 'M83',
      nextTitle: 'Wait',
      nextArtist: 'M83',
      nowMs: base + 100,
      trackChangedAtMs: base,
    }),
    false
  );
});

test('blocks paused second-tab thumbnail signature on active playing track change', () => {
  const pausedVideoData = `data:image/jpeg;base64,${'V'.repeat(120)}`;
  const videoSig = computeDataUrlSignature(pausedVideoData);
  const now = 50_000;

  const suppressedMap = new Map([[videoSig, now + SUPPRESSED_SIG_TTL_MS]]);

  // Song B arrives Playing, but Chromium SMTC lags with Video X's suppressed thumbnail bytes
  const blocked = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack: {
      title: 'Song A',
      artist: 'Artist A',
      album: '',
      smtcSignature: computeDataUrlSignature(DATA_A),
      thumbnail: DATA_A,
    },
    incoming: { title: 'Song B', artist: 'Artist B', album: '', thumbnail: pausedVideoData },
    cachedCoverForTrack: '',
    currentCachedThumbnail: '',
    suppressedSignatures: suppressedMap,
    isBrowserSource: true,
    nowMs: now + 200,
    trackChangedAtMs: now + 200,
  });
  assert.equal(blocked.isStaleSmtc, true);
  assert.equal(blocked.thumbnail, '');
  assert.equal(blocked.shouldCacheForTrack, false);
  assert.equal(blocked.shouldForceThumbRepoll, true);

  // Returning to Song B when it already has a cached cover shows Song B's cover immediately
  const blockedWithCache = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack: null,
    incoming: { title: 'Song B', artist: 'Artist B', album: '', thumbnail: pausedVideoData },
    cachedCoverForTrack: REMOTE_B,
    currentCachedThumbnail: '',
    suppressedSignatures: suppressedMap,
    isBrowserSource: true,
    nowMs: now + 200,
    trackChangedAtMs: now + 200,
  });
  assert.equal(blockedWithCache.isStaleSmtc, true);
  assert.equal(blockedWithCache.thumbnail, REMOTE_B);
  assert.equal(blockedWithCache.shouldCacheForTrack, false);
});

test('blocks previously-paused video cover on different song yet allows it on the video itself', () => {
  const pausedVideoData = `data:image/jpeg;base64,${'P'.repeat(120)}`;
  const videoSig = computeDataUrlSignature(pausedVideoData);
  const now = 60_000;

  const pausedMap = new Map([
    [videoSig, { title: 'Paused YouTube Video', artist: 'Channel X', expiresAt: now + PAUSED_TRACK_SIG_TTL_MS }],
  ]);

  assert.equal(
    hasForeignPausedOrSuppressedSignature({
      incomingSig: videoSig,
      incomingTitle: 'My Favorite Song',
      pausedTrackSignatures: pausedMap,
      nowMs: now + 1000,
    }),
    true
  );

  // Allowed when the user actually switches back to that paused video
  assert.equal(
    hasForeignPausedOrSuppressedSignature({
      incomingSig: videoSig,
      incomingTitle: 'Paused YouTube Video',
      pausedTrackSignatures: pausedMap,
      nowMs: now + 1000,
    }),
    false
  );

  // Browser track changes with a fresh data URL always request one silent verification repoll
  const browserFresh = evaluateIncomingTrackCover({
    titleChanged: true,
    prevTrack: null,
    incoming: { title: 'Song B', artist: 'Artist B', album: '', thumbnail: DATA_B },
    cachedCoverForTrack: '',
    currentCachedThumbnail: '',
    pausedTrackSignatures: pausedMap,
    isBrowserSource: true,
    nowMs: now + 1000,
    trackChangedAtMs: now + 1000,
  });
  assert.equal(browserFresh.isStaleSmtc, false);
  assert.equal(browserFresh.thumbnail, DATA_B);
  assert.equal(browserFresh.shouldVerifyOnce, true);
});
