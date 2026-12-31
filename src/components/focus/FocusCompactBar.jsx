import React, { useMemo } from 'react';
import { Music } from 'lucide-react';
import { useI18n } from '../../i18n';
import {
  FOCUS_RING_RADIUS,
  computeFocusRingProgress,
  splitCountdownSegments,
  resolveMediaAccent,
} from '../../focus/focusCompactBar.mjs';
import './focus-compact-bar.css';

function FocusRing({ ring }) {
  return (
    <span className="focus-ring" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 18 18">
        <circle
          className="focus-ring-track"
          cx="9"
          cy="9"
          r={FOCUS_RING_RADIUS}
          fill="none"
          strokeWidth="1.9"
        />
        <circle
          className="focus-ring-arc"
          cx="9"
          cy="9"
          r={FOCUS_RING_RADIUS}
          fill="none"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeDasharray={ring.circumference}
          strokeDashoffset={ring.strokeDashoffset}
          transform="rotate(-90 9 9)"
        />
      </svg>
    </span>
  );
}

function Countdown({ formattedTime, segments }) {
  return (
    <span className="focus-notch-countdown" aria-label={formattedTime}>
      {segments.map((seg, idx) => (
        <span
          key={`${segments.length - idx}-${seg.char}`}
          className={`focus-countdown-char ${seg.isDim ? 'is-dim' : ''} ${seg.isColon ? 'is-colon' : ''}`}
          aria-hidden="true"
        >
          {seg.char}
        </span>
      ))}
    </span>
  );
}

export default function FocusCompactBar({
  timerSeconds,
  focusMinutes,
  formattedTime = '00:00',
  mediaActive = false,
  mediaPeeking = false,
  currentMedia = null,
  musicAccent = null,
  islandMusicColour = true,
  onOpenMusic = null,
  onOpenFocus = null,
}) {
  const { lang } = useI18n();

  const ring = useMemo(
    () => computeFocusRingProgress({ timerSeconds, focusMinutes, radius: FOCUS_RING_RADIUS }),
    [timerSeconds, focusMinutes],
  );

  const segments = useMemo(() => splitCountdownSegments(formattedTime), [formattedTime]);

  const accent = useMemo(
    () => resolveMediaAccent({ musicAccent, islandMusicColour }),
    [musicAccent, islandMusicColour],
  );

  const fallbackTitle = lang === 'tr' ? 'Müzik' : 'Music';
  const title = currentMedia?.title?.trim() || fallbackTitle;
  const artist = currentMedia?.artist?.trim() || '';
  const trackLabel = artist ? `${title} — ${artist}` : title;

  if (!mediaActive) {
    return (
      <div className={`focus-compact-bar phase-${ring.phase} is-solo`}>
        <FocusRing ring={ring} />
        <Countdown formattedTime={formattedTime} segments={segments} />
      </div>
    );
  }

  return (
    <div
      className={`focus-compact-bar phase-${ring.phase} is-dual ${mediaPeeking ? 'is-peeking' : ''}`}
      style={{
        '--media-accent-rgb': accent.rgb,
        '--media-accent-hex': accent.hex,
      }}
    >
      <button
        type="button"
        className="focus-dual-media"
        title={trackLabel}
        aria-label={trackLabel}
        onClick={(event) => onOpenMusic?.(event)}
      >
        <span className="focus-dual-cover">
          {currentMedia?.thumbnail ? (
            <img src={currentMedia.thumbnail} alt="" className="focus-dual-cover-img" />
          ) : (
            <span className="focus-dual-cover-fallback" aria-hidden="true">
              <Music size={10} strokeWidth={2.3} />
            </span>
          )}
        </span>
        <span className="focus-dual-title-wrap" aria-hidden={!mediaPeeking}>
          <span className="focus-dual-title">{title}</span>
        </span>
      </button>

      <span className="focus-dual-divider" aria-hidden="true" />

      <button
        type="button"
        className="focus-dual-timer"
        aria-label={formattedTime}
        onClick={(event) => onOpenFocus?.(event)}
      >
        <FocusRing ring={ring} />
        <Countdown formattedTime={formattedTime} segments={segments} />
      </button>
    </div>
  );
}
