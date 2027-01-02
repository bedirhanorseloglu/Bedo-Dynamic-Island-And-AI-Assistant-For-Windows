/**
 * Pure directional track-transition state machine for Next/Prev skips
 * and automatic playlist progression. Importable in Node unit tests.
 */

export const SKIP_INTENT_TTL_MS = 2200;
export const ANTICIPATION_SETTLE_MS = 460;
export const TRANSITION_DURATION_MS = 460;
export const BUTTON_KICK_DURATION_MS = 240;

function normalizeTrackText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function buildTrackKey(media) {
  if (!media || !media.hasSession) return '';
  const title = String(media.title || '').trim();
  if (!title) return '';
  const artist = String(media.artist || '').trim();
  return JSON.stringify([media.sourceApp || '', title, artist]);
}

export function snapshotTrack(media, display = null) {
  return {
    key: buildTrackKey(media),
    sourceApp: media?.sourceApp || '',
    title: String(media?.title || ''),
    artist: String(media?.artist || ''),
    album: String(media?.album || ''),
    thumbnail: String(media?.thumbnail || ''),
    primaryLine: String(display?.primaryLine || ''),
    secondaryLine: String(display?.secondaryLine || ''),
    isLyricsMode: Boolean(display?.isLyricsMode),
  };
}

export function createTrackTransitionState(initialMedia = null, initialDisplay = null) {
  return {
    phase: 'idle', // 'idle' | 'anticipating' | 'transitioning'
    direction: 'next', // 'next' | 'prev'
    transitionId: 0,
    lastTransitionAt: 0,
    buttonKickDir: null, // 'next' | 'prev' | null
    buttonKickId: 0,
    prevKickId: 0,
    nextKickId: 0,
    pendingIntentDir: null,
    pendingIntentAt: 0,
    currentTrack: snapshotTrack(initialMedia, initialDisplay),
    outgoingTrack: null,
  };
}

export function reduceTrackTransition(state, action) {
  if (!action || typeof action.type !== 'string') return state;

  switch (action.type) {
    case 'SKIP_CLICK': {
      const direction = action.direction === 'prev' ? 'prev' : 'next';
      const nowMs = typeof action.nowMs === 'number' ? action.nowMs : Date.now();
      const isTransitioning = state.phase === 'transitioning';
      return {
        ...state,
        phase: isTransitioning ? 'transitioning' : 'anticipating',
        direction: isTransitioning ? state.direction : direction,
        buttonKickDir: direction,
        buttonKickId: state.buttonKickId + 1,
        prevKickId: direction === 'prev' ? state.prevKickId + 1 : state.prevKickId,
        nextKickId: direction === 'next' ? state.nextKickId + 1 : state.nextKickId,
        pendingIntentDir: direction,
        pendingIntentAt: nowMs,
      };
    }

    case 'MEDIA_UPDATED': {
      const nowMs = typeof action.nowMs === 'number' ? action.nowMs : Date.now();
      const nextSnap = snapshotTrack(action.media, action.display);

      if (!nextSnap.key) {
        return {
          ...state,
          phase: 'idle',
          currentTrack: nextSnap,
          outgoingTrack: null,
          pendingIntentDir: null,
          pendingIntentAt: 0,
        };
      }

      if (!state.currentTrack?.key) {
        return {
          ...state,
          currentTrack: nextSnap,
          outgoingTrack: null,
        };
      }

      const normNextTitle = normalizeTrackText(nextSnap.title);
      const normCurrTitle = normalizeTrackText(state.currentTrack.title);
      const sameTitle = Boolean(normNextTitle && normCurrTitle && normNextTitle === normCurrTitle);
      const sameTrackHydration =
        nextSnap.sourceApp === state.currentTrack.sourceApp &&
        sameTitle &&
        (!normalizeTrackText(state.currentTrack.artist) ||
          !normalizeTrackText(nextSnap.artist) ||
          state.phase === 'transitioning' ||
          (state.lastTransitionAt > 0 && nowMs - state.lastTransitionAt <= 2500));

      // Same track (e.g. late HD cover art, position tick, lyric advance, or two-phase Chromium artist hydration):
      // update snapshot silently without replaying the slide transition or flashing blank art.
      // While anticipating a skip, freeze the outgoing lyric/mode snapshot so optimistic position=0
      // never overwrites the outgoing track's displayed lines before the next track arrives.
      if (nextSnap.key === state.currentTrack.key || sameTrackHydration) {
        const mergedThumb = nextSnap.thumbnail || state.currentTrack.thumbnail;
        const mergedAlbum = nextSnap.album || state.currentTrack.album;
        const mergedArtist = nextSnap.artist || state.currentTrack.artist;
        const freezeDisplayForSkip = state.phase === 'anticipating';
        const hasDisplayUpdate = Boolean(action.display) && !freezeDisplayForSkip;
        const mergedPrimaryLine = hasDisplayUpdate
          ? nextSnap.primaryLine
          : state.currentTrack.primaryLine;
        const mergedSecondaryLine = hasDisplayUpdate
          ? nextSnap.secondaryLine
          : state.currentTrack.secondaryLine;
        const mergedIsLyricsMode = hasDisplayUpdate
          ? nextSnap.isLyricsMode
          : state.currentTrack.isLyricsMode;
        if (
          mergedThumb === state.currentTrack.thumbnail &&
          mergedAlbum === state.currentTrack.album &&
          mergedArtist === state.currentTrack.artist &&
          mergedPrimaryLine === state.currentTrack.primaryLine &&
          mergedSecondaryLine === state.currentTrack.secondaryLine &&
          mergedIsLyricsMode === state.currentTrack.isLyricsMode &&
          nextSnap.key === state.currentTrack.key
        ) {
          return state;
        }
        return {
          ...state,
          currentTrack: {
            ...state.currentTrack,
            key: nextSnap.key || state.currentTrack.key,
            artist: mergedArtist,
            album: mergedAlbum,
            thumbnail: mergedThumb,
            primaryLine: mergedPrimaryLine,
            secondaryLine: mergedSecondaryLine,
            isLyricsMode: mergedIsLyricsMode,
          },
        };
      }

      const intentFresh =
        Boolean(state.pendingIntentDir) &&
        nowMs - state.pendingIntentAt <= SKIP_INTENT_TTL_MS;
      const resolvedDir = intentFresh ? state.pendingIntentDir : 'next';

      return {
        ...state,
        phase: 'transitioning',
        direction: resolvedDir,
        transitionId: state.transitionId + 1,
        lastTransitionAt: nowMs,
        outgoingTrack: state.currentTrack,
        currentTrack: nextSnap,
        pendingIntentDir: null,
        pendingIntentAt: 0,
      };
    }

    case 'ANTICIPATION_TIMEOUT': {
      if (state.phase !== 'anticipating') return state;
      return {
        ...state,
        phase: 'idle',
      };
    }

    case 'TRANSITION_COMPLETE': {
      if (
        state.phase !== 'transitioning' ||
        state.transitionId !== action.transitionId
      ) {
        return state;
      }
      const hasQueuedSkip =
        Boolean(state.pendingIntentDir) &&
        state.pendingIntentAt > state.lastTransitionAt;
      return {
        ...state,
        phase: hasQueuedSkip ? 'anticipating' : 'idle',
        direction: hasQueuedSkip ? state.pendingIntentDir : state.direction,
        outgoingTrack: null,
      };
    }

    case 'BUTTON_KICK_COMPLETE': {
      if (state.buttonKickId !== action.buttonKickId) return state;
      return {
        ...state,
        buttonKickDir: null,
      };
    }

    default:
      return state;
  }
}
