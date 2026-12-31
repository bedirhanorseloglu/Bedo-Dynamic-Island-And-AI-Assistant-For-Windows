import React, { useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import RoboEyes from '../../RoboEyes';
import { shouldWakeFace, voicePose } from '../../bedo/voicePose.mjs';
import './voice-face.css';
import { useVoiceMotion } from './useVoiceMotion';

const centered = { x: 0, y: 0 };

export default function BedoVoiceFace({
  mode, micLive, micLevel, active, mood, reaction, blinkingEnabled = true, trackCursor = true, ...appearance
}) {
  const reducedMotion = useReducedMotion();
  const { state, asleep, animated, strength } = voicePose({
    mode, micLive, micLevel, active, reducedMotion, reaction,
  });
  const face = useRef(null);
  useVoiceMotion(face, state, animated);
  const previous = useRef(state);
  useLayoutEffect(() => {
    const wake = shouldWakeFace(previous.current, state, animated);
    previous.current = state;
    if (!wake || !face.current.animate) return;
    const animation = face.current.animate([
      { transform: 'translateY(1.5px) scale(.96)' },
      { transform: 'translateY(-1px) scale(1.035)', offset: .48 },
      { transform: 'none' },
    ], { duration: 420, easing: 'ease-in-out' });
    return () => animation.cancel();
  }, [state, animated]);

  return (
    <span
      ref={face}
      className="bedo-voice-face"
      data-state={state}
      data-motion={animated ? 'on' : 'off'}
      style={{ '--voice-strength': strength }}
    >
      <RoboEyes
        {...appearance}
        active={active}
        reaction={reaction}
        mood={asleep ? 'sleepy' : mood}
        blinkingEnabled={blinkingEnabled && !asleep}
        micLevel={micLive ? micLevel : 0}
        trackCursor={trackCursor}
        forcedLook={!trackCursor || asleep || reducedMotion || state === 'thinking' ? centered : null}
      />
    </span>
  );
}
