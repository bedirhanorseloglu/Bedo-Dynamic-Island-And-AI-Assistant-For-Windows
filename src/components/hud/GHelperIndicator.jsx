import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Camera, Gamepad2, Gauge, Keyboard, Layers, Lock, Mic, Monitor, Palette,
  SlidersHorizontal, Sun, Sunrise, Touchpad,
} from 'lucide-react';
import { ghelperPresentation } from '../../hud/ghelperPresentation.mjs';
import './ghelper-indicator.css';

const icons = {
  backlight: Sunrise, keyboard: Keyboard, mic: Mic, 'mic-mute': Mic,
  touchpad: Touchpad, lock: Lock, display: Monitor, camera: Camera,
  gauge: Gauge, gamepad: Gamepad2, layers: Layers, sun: Sun, palette: Palette,
};

function AuraSpectrum({ background, effect }) {
  const duration = useReducedMotion() ? 0 : 0.16;
  return (
    <span className="gh-spectrum" aria-hidden="true">
      <AnimatePresence initial={false}>
        <motion.span
          key={effect + background}
          data-effect={effect}
          style={{ background }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { delay: duration, duration: 0 } }}
          transition={{ duration, ease: 'easeOut' }}
        />
      </AnimatePresence>
    </span>
  );
}

export default function GHelperIndicator({ data, status, perfModes, gpuModes, t }) {
  const { category, isMuted, gradient, color, color2 } = data;
  const { label, value, level } = ghelperPresentation(data, t);
  const mode = category === 'mode' ? perfModes[data.modeIndex ?? status.performanceMode]
    : category === 'gpu' ? gpuModes[data.gpuIndex ?? status.gpuMode] : null;
  const Icon = mode?.icon || icons[data.icon] || SlidersHorizontal;
  const muted = category === 'mic' && isMuted;
  const aura = category === 'aura';

  return (
    <div
      className={`gh-indicator cat-${category} ${level === 0 ? 'is-off' : ''}`}
      style={{ '--gh-tint': mode?.color || color }}
      role="status"
      title={`${label} · ${value}`}
    >
      <span key={category + (mode?.name || '')} className={`gh-symbol ${muted ? 'is-mic-muted' : ''}`} aria-hidden="true">
        <Icon size={18} strokeWidth={2} />
      </span>
      <span className="gh-label">{label}</span>
      <span className="gh-value" key={`value-${value}`}>{value}</span>
      {level !== null && (
        <span className="gh-steps" aria-hidden="true">
          {[1, 2, 3].map(step => <i key={step} className={level >= step ? 'lit' : ''} />)}
        </span>
      )}
      {aura && (
        <AuraSpectrum
          effect={data.effectType || 'static'}
          background={gradient || `linear-gradient(90deg, ${color || '#60d8ff'}, ${color2 || color || '#ff6699'})`}
        />
      )}
    </div>
  );
}
