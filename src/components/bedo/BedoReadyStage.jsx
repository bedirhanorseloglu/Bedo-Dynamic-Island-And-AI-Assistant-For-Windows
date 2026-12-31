import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import './bedo-ready.css';
import { voiceScale } from '../../bedo/voiceScale.mjs';
export function BedoLiveAura({ active, auraMode, micLive, micLevel, documentVisible }) {
  const id = React.useId();
  const reduced = useReducedMotion();
  const speaking = auraMode === 'speaking';
  const visible = active && (micLive || speaking);
  return (
    <AnimatePresence>
      {visible && (
        <motion.span
          key="voice"
          aria-hidden="true"
          className="bedo-ribbon"
          data-paused={!documentVisible}
          data-speaking={speaking}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.28 }}
        >
          <svg viewBox="0 0 320 80" preserveAspectRatio="none"
            style={{ transform: 'scaleY(' + voiceScale(micLevel, speaking, reduced) + ')' }}>
            <defs>
              <linearGradient id={id}>
                <stop stopColor="var(--sky)" stopOpacity="0" />
                <stop offset=".2" stopColor="var(--sky)" />
                <stop offset=".5" stopColor="var(--ice)" />
                <stop offset=".8" stopColor="var(--iris)" />
                <stop offset="1" stopColor="var(--iris)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g fill="none" stroke={'url(#' + id + ')'} strokeLinecap="round">
              <path d="M0 40 C32 40 42 21 65 40 S96 76 125 40 H195 C224 4 232 21 255 40 S288 40 320 40" />
              <path d="M0 40 C42 40 48 58 74 40 S99 13 125 40 H195 C221 67 220 58 246 40 S278 40 320 40" />
              <path d="M0 40 Q39 26 69 44 T125 40 H195 Q222 20 251 36 T320 40" />
            </g>
          </svg>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

const TOP_WAVE_BARS = [
  { weight: 0.45, delay: 0.0 },
  { weight: 0.82, delay: 0.14 },
  { weight: 1.0, delay: 0.28 },
  { weight: 0.82, delay: 0.42 },
  { weight: 0.45, delay: 0.56 },
];

/**
 * Compact state-aware wave / indicator for the top header row (isTop mode).
 * - SPEAKING: always animates fluid emerald harmonic bars (even if mic is muted)
 * - LISTENING (mic live): settles at rest and reacts live to micLevel
 * - THINKING: micro orbital spinner
 */
export function BedoTopStateWave({
  auraMode = 'listening',
  isMicLive = false,
  micLevel = 0,
  documentVisible = true,
}) {
  const reduced = useReducedMotion();
  if (auraMode === 'speaking') {
    return (
      <span
        className={`bedo-top-wave is-speaking ${documentVisible ? '' : 'is-paused'}`}
        aria-hidden="true"
      >
        {TOP_WAVE_BARS.map((bar, idx) => (
          <i key={idx} style={{ animationDelay: `${bar.delay}s` }} />
        ))}
      </span>
    );
  }

  if (auraMode === 'thinking') {
    return (
      <span
        className={`bedo-wake-mini-spinner ${documentVisible ? '' : 'is-paused'}`}
        aria-hidden="true"
      />
    );
  }

  if (auraMode === 'listening' && isMicLive) {
    const clamped = Math.max(0, Math.min(1, Number(micLevel) || 0));
    const hasVoice = documentVisible && !reduced && clamped > 0.06;
    return (
      <span
        className={`bedo-top-wave is-listening ${hasVoice ? 'has-voice' : 'is-idle'} ${documentVisible ? '' : 'is-paused'}`}
        aria-hidden="true"
      >
        {TOP_WAVE_BARS.map((bar, idx) => {
          const height = hasVoice
            ? Math.min(13, Math.max(4, Math.round(4 + clamped * 9 * bar.weight)))
            : Math.round(4 + bar.weight * 3);
          return (
            <i
              key={idx}
              style={{
                height: `${height}px`,
                animationDelay: `${bar.delay}s`,
              }}
            />
          );
        })}
      </span>
    );
  }

  return null;
}

/**
 * Minimal editorial status line shown beneath the centered Bedo orb.
 */
export function BedoReadyStatusLine({
  statusText,
  statusTone = 'listening',
  langCode = 'tr',
  running = false,
  effectiveMicMuted = false,
  onUnmuteMic,
}) {
  const reduced = useReducedMotion();
  const isTr = langCode === 'tr';
  const showInlineUnmute = Boolean(running && effectiveMicMuted && typeof onUnmuteMic === 'function');

  return (
    <div role="status" className={`bedo-editorial-status is-${statusTone}`}>
      <AnimatePresence mode="wait">
        <motion.span
          key={statusText}
          className="bedo-editorial-label"
          initial={{ opacity: 0, y: 4, filter: 'blur(3px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -4, filter: 'blur(3px)' }}
          transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {statusText}
        </motion.span>
      </AnimatePresence>

      {showInlineUnmute && (
        <>
          <span className="bedo-editorial-sep" aria-hidden="true">·</span>
          <button
            type="button"
            className="bedo-editorial-action"
            onClick={onUnmuteMic}
          >
            {isTr ? 'Mikrofonu aç' : 'Enable mic'}
          </button>
        </>
      )}
    </div>
  );
}
