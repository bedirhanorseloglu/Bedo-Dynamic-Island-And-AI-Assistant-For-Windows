import React, { useEffect, useRef, useState } from 'react';
import { MotionConfig, useReducedMotion } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import { getPreview } from '../../releases/previewCatalog.mjs';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import * as update from './Release110Scenes';
import * as current from './Release1015Scenes';
import * as legacy from './ReleaseLegacyRealScenes';
import * as archive from './ReleaseArchiveScenes';
import './preview-player.css';

import * as patch from './Release111Scenes';

import * as drop from './DropWhatsAppScene';
const scenes = { ...drop, ...patch, ...update, ...current, ...legacy, ...archive };

export default function WhatsNewVisualStage(props) {
  return <PreviewPlayer key={props.preset} {...props} />;
}

function PreviewPlayer({ preset, appearance, langCode = 'tr', capture = false }) {
  const { component, steps } = getPreview(preset);
  const Scene = scenes[component];
  const resolved = resolveRoboAppearance(appearance);
  const reduced = useReducedMotion();
  const root = useRef(null);
  const [visible, setVisible] = useState(capture);
  const [run, setRun] = useState(0);
  const [step, setStep] = useState(0);
  const [manual, setManual] = useState(false);
  const replay = langCode === 'tr' ? 'Yeniden oynat' : 'Replay';
  const last = steps.length - 1;
  const index = reduced && !manual && !run ? last : step;

  useEffect(() => {
    if (capture) return;
    let inView = false;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer.observe(root.current);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [capture]);

  useEffect(() => {
    if (!visible || manual || index >= last) return;
    const timer = setTimeout(() => setStep(index + 1), Math.min(1550, 3400 / last));
    return () => clearTimeout(timer);
  }, [index, last, visible, manual, run]);

  return (
    <div ref={root} className="wn-player" data-preset={preset} data-step={index} style={resolved.cssVars}>
      <div className="wn-stage" inert>
        <MotionConfig reducedMotion="user">
          {visible && <Scene key={run} {...resolved} appearance={resolved} langCode={langCode} step={index} />}
        </MotionConfig>
      </div>
      {!capture && (
        <div className="wn-controls">
          {steps.map((label, i) => (
            <button key={i} type="button" aria-pressed={index === i}
              onClick={() => { setManual(true); setStep(i); }}>{label[langCode] || label.en}</button>
          ))}
          <button className="wn-replay" aria-label={replay} title={replay} type="button" onClick={() => {
            setManual(false);
            setStep(0);
            setRun(n => n + 1);
          }}>
            <RotateCcw size={14} /><span>{replay}</span>
          </button>
        </div>
      )}
    </div>
  );
}
