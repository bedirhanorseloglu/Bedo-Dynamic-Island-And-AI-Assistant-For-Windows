import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import {
  LYRIC_LINE_TRANSITION_MS,
  createLyricsLineState,
  reduceLyricsLineState,
} from './lyricsTransitionState.mjs';

/**
 * Unified right-panel stage for track metadata and synced lyrics.
 * - Keeps outgoing track content (including its exact visible lyric lines)
 *   mounted inside the directional horizontal deck transition.
 * - Drives smooth Apple Music vertical line-to-line lyric glides during
 *   playback while suppressing them during horizontal track changes.
 * - Never toggles layer keys back to 'idle' when transitions finish.
 */
export default function MusicLyricsStage({
  hasSession,
  isPlaying,
  displayTrack,
  outgoingTrack,
  isTrackTransitioning,
  transitionId,
  showLyricsMode,
  primaryLine,
  secondaryLine,
  activeLyricIndex,
  onOpenMediaSource,
  t,
}) {
  const displaySubtitle = displayTrack?.artist || displayTrack?.album || '';
  const outgoingSubtitle = outgoingTrack?.artist || outgoingTrack?.album || '';
  const trackKey = displayTrack?.key || '';
  const lineKey = `${trackKey}__${activeLyricIndex}__${primaryLine || ''}`;

  const [lyricState, dispatchLyric] = useReducer(
    reduceLyricsLineState,
    {
      trackKey,
      lineKey: showLyricsMode ? lineKey : '',
      primaryLine: showLyricsMode ? primaryLine : '',
      secondaryLine: showLyricsMode ? secondaryLine : '',
    },
    createLyricsLineState
  );

  const prevIndexRef = useRef(activeLyricIndex);

  useLayoutEffect(() => {
    const prevIdx = prevIndexRef.current;
    prevIndexRef.current = activeLyricIndex;
    const isSeekJump =
      typeof prevIdx === 'number' &&
      typeof activeLyricIndex === 'number' &&
      prevIdx >= 0 &&
      activeLyricIndex >= 0 &&
      Math.abs(activeLyricIndex - prevIdx) > 1;

    dispatchLyric({
      type: 'SYNC_LINE',
      trackKey,
      lineKey: showLyricsMode ? lineKey : '',
      primaryLine: showLyricsMode ? primaryLine : '',
      secondaryLine: showLyricsMode ? secondaryLine : '',
      suppressAnimation: Boolean(isTrackTransitioning || !showLyricsMode || isSeekJump),
    });
  }, [trackKey, lineKey, primaryLine, secondaryLine, showLyricsMode, isTrackTransitioning, activeLyricIndex]);

  useEffect(() => {
    if (!lyricState.isTransitioning) return undefined;
    const activeSeq = lyricState.lineSeq;
    const timer = setTimeout(() => {
      dispatchLyric({ type: 'LINE_TRANSITION_COMPLETE', lineSeq: activeSeq });
    }, LYRIC_LINE_TRANSITION_MS);
    return () => clearTimeout(timer);
  }, [lyricState.isTransitioning, lyricState.lineSeq]);

  // Track same-track lyrics-mode toggles (e.g. late lyrics load or toggle button)
  const prevModeRef = useRef({ showLyricsMode, trackKey });
  const [modeEnterSeq, setModeEnterSeq] = useState(0);

  useLayoutEffect(() => {
    const prev = prevModeRef.current;
    prevModeRef.current = { showLyricsMode, trackKey };
    if (
      prev.showLyricsMode !== showLyricsMode &&
      prev.trackKey === trackKey &&
      !isTrackTransitioning
    ) {
      setModeEnterSeq((seq) => seq + 1);
    }
  }, [showLyricsMode, trackKey, isTrackTransitioning]);

  const activePrimaryText = showLyricsMode
    ? lyricState.currentPrimary || primaryLine
    : hasSession
      ? displayTrack?.title || primaryLine
      : primaryLine;
  const activeSecondaryText = showLyricsMode
    ? lyricState.currentSecondary || secondaryLine
    : hasSession
      ? displaySubtitle
      : secondaryLine;

  const isLyricSliding = Boolean(
    showLyricsMode &&
      !isTrackTransitioning &&
      lyricState.isTransitioning &&
      lyricState.outgoingPrimary
  );

  const shouldAnimateModeEnter = modeEnterSeq > 0 && !isTrackTransitioning;

  return (
    <div className="music-right-stage">
      {outgoingTrack && (
        <div
          key={`stage-out-${transitionId}`}
          className="music-stage-layer is-outgoing"
          aria-hidden="true"
        >
          {outgoingTrack.isLyricsMode && outgoingTrack.primaryLine ? (
            <div className="music-mode-panel is-lyrics-panel">
              <div className="music-track-header-row">
                <div className="music-track-header">
                  <span className="music-track-title-inline">{outgoingTrack.title}</span>
                  {outgoingSubtitle && (
                    <span className="music-track-artist">{outgoingSubtitle}</span>
                  )}
                </div>
              </div>
              <div className="music-lyrics-box">
                <p className="lyric-line-active">{outgoingTrack.primaryLine}</p>
                {outgoingTrack.secondaryLine && (
                  <p className="lyric-line-next">{outgoingTrack.secondaryLine}</p>
                )}
              </div>
            </div>
          ) : (
            <div className="music-mode-panel is-meta-panel">
              <div className="music-primary-row">
                <div className="music-lyrics-box">
                  <p className="lyric-line-active">{outgoingTrack.title}</p>
                  {outgoingSubtitle && (
                    <p className="lyric-line-next">{outgoingSubtitle}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div
        key={`stage-in-${transitionId}`}
        className={`music-stage-layer is-current ${
          isTrackTransitioning ? 'is-incoming' : ''
        }`}
        onClick={hasSession ? onOpenMediaSource : undefined}
        title={hasSession ? t('home.openMediaSource') : undefined}
        style={hasSession ? { cursor: 'pointer' } : undefined}
        aria-live="polite"
      >
        {showLyricsMode ? (
          <div
            key={`mode-lyrics-${modeEnterSeq}`}
            className={`music-mode-panel is-lyrics-panel ${
              shouldAnimateModeEnter ? 'is-mode-enter' : ''
            }`}
          >
            <div className="music-track-header-row">
              <div className="music-track-header">
                <span className="music-track-title-inline">{displayTrack?.title}</span>
                {displaySubtitle && (
                  <span className="music-track-artist">{displaySubtitle}</span>
                )}
              </div>
              <span
                className={`music-header-eq ${isPlaying ? 'is-playing' : ''}`}
                aria-hidden="true"
              >
                <i /><i /><i /><i />
              </span>
            </div>

            <div className="music-lyrics-stage">
              {isLyricSliding && (
                <div
                  key={`ly-out-${lyricState.lineSeq}`}
                  className="music-lyric-layer is-lyric-outgoing music-lyrics-box"
                  aria-hidden="true"
                >
                  <p className="lyric-line-active">{lyricState.outgoingPrimary}</p>
                  {lyricState.outgoingSecondary && (
                    <p className="lyric-line-next">{lyricState.outgoingSecondary}</p>
                  )}
                </div>
              )}

              <div
                key={`ly-in-${lyricState.lineSeq}`}
                className={`music-lyric-layer is-lyric-current music-lyrics-box ${
                  isLyricSliding ? 'is-lyric-incoming' : ''
                }`}
              >
                <p className="lyric-line-active">{activePrimaryText}</p>
                {activeSecondaryText && (
                  <p className="lyric-line-next">{activeSecondaryText}</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            key={`mode-meta-${modeEnterSeq}`}
            className={`music-mode-panel is-meta-panel ${
              shouldAnimateModeEnter ? 'is-mode-enter' : ''
            }`}
          >
            <div className="music-primary-row">
              <div className="music-lyrics-box">
                <p className="lyric-line-active">{activePrimaryText}</p>
                {activeSecondaryText && (
                  <p className="lyric-line-next">{activeSecondaryText}</p>
                )}
              </div>
              {hasSession && (
                <span
                  className={`music-header-eq ${isPlaying ? 'is-playing' : ''}`}
                  aria-hidden="true"
                >
                  <i /><i /><i /><i />
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
