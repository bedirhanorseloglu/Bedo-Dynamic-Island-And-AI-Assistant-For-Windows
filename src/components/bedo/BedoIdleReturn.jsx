import React, { useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { canGlanceAfterToast, shouldGlanceAfterToast } from '../../notifications/toastMotion.mjs';
import { batteryReturnPose } from '../../hud/levelPresentation.mjs';

export default function BedoIdleReturn({ mode, visible, mood, reaction, preview, batteryKind, children }) {
  const face = useRef(null);
  const previous = useRef(mode);
  const reducedMotion = useReducedMotion();
  const eligible = canGlanceAfterToast({ visible, reducedMotion, mood, reaction, preview });
  const powerReady = eligible && mood === 'normal' && !reaction;

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = mode;
    const pose = batteryReturnPose(from, mode, batteryKind, powerReady);
    if (pose && face.current.animate) {
      const nod = face.current.animate([
        { transform: 'none' },
        { transform: pose, offset: 0.42 },
        { transform: 'none' },
      ], { duration: 460, delay: 90, easing: 'ease-in-out' });
      return () => nod.cancel();
    }
    if (!shouldGlanceAfterToast(from, mode, eligible)) return;

    // Move the gaze independently of the outfit, blinking and expression transforms.
    const head = face.current;
    const eyes = head.querySelectorAll('.robo-eye');
    if (eyes.length !== 2 || !head.animate) return;
    const timing = { duration: 560, delay: 65, easing: 'ease-in-out' };
    const animations = [
      head.animate([
        { transform: 'none' },
        { transform: 'translate(-1.5px, -0.5px) rotate(-3deg)', offset: 0.4 },
        { transform: 'none' },
      ], timing),
      ...Array.from(eyes, eye => eye.animate([
        { translate: '0px' },
        { translate: '-1.7px 0px', offset: 0.3 },
        { translate: '-1.7px 0px', offset: 0.55 },
        { translate: '0px' },
      ], timing)),
    ];
    return () => animations.forEach(animation => animation.cancel());
  }, [mode, eligible, powerReady, batteryKind]);

  return <div ref={face} className="idle-eyes-center">{children}</div>;
}
