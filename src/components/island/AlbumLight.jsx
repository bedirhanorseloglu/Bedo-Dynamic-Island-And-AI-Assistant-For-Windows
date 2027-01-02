import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { albumLightStrength, lightBudget } from '../../media/albumLight.mjs';
import { SKIP_INTENT_TTL_MS } from '../music-tab/trackTransitionState.mjs';
import { createAlbumShader } from './albumShader.js';
import './albumLight.css';

function AnimatedLight({ palette, transition, fps, listen }) {
  const host = useRef(null);
  const [engine, setEngine] = useState();
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 80;
    // Keep context creation off the initial shell morph and skip short-lived mounts.
    let renderer;
    const idle = requestIdleCallback(() => {
      renderer = createAlbumShader(canvas);
      if (renderer) host.current.appendChild(canvas);
      setEngine(renderer);
    }, { timeout: 350 });
    return () => {
      cancelIdleCallback(idle);
      renderer?.dispose();
      canvas.remove();
    };
  }, []);
  useEffect(() => {
    engine?.change(palette, transition.current.direction, transition.current.at);
  }, [palette, transition, engine]);
  useEffect(() => { engine?.run(fps); }, [fps, engine]);
  useEffect(() => {
    if (!listen || engine === undefined) return;
    const layer = host.current.parentElement;
    const stop = window.twocode?.watchAlbumBands?.(values => {
      if (engine?.isReady()) engine.receive(values);
      else layer.style.setProperty('--album-pulse', String(1 + values[0] / 1800));
    });
    return () => {
      stop?.();
      layer.style.removeProperty('--album-pulse');
    };
  }, [listen, engine]);
  return <div className="album-refraction" ref={host} />;
}

export default function AlbumLight({ palette, mode, tab, playing, skip, trackKey, rhythm, visible, saver }) {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const transition = useRef({ direction: 'next', at: 0 });
  useLayoutEffect(() => {
    const at = performance.now();
    transition.current = { at, direction: skip && at - skip.at <= SKIP_INTENT_TTL_MS ? skip.direction : 'next' };
  }, [trackKey]);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  if (!palette) return null;
  const { fps, listen } = lightBudget({ visible, playing, mode, saver, reduced, rhythm });
  return (
    <div
      aria-hidden="true"
      className="album-light"
      data-motion={fps ? 'flow' : !visible || saver || mode === 'idle' ? 'still' : 'settle'}
      data-direction={transition.current.direction}
      style={{ '--album-strength': albumLightStrength(mode, tab, playing) }}
    >
      {palette.map((color, index) => (
        <span key={index} style={{ color }} />
      ))}
      {fps > 0 && <AnimatedLight palette={palette} transition={transition} fps={fps} listen={listen} />}
    </div>
  );
}
