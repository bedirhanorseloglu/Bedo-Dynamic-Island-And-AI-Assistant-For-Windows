import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { hardwareControls } from '../../hud/homeControls.mjs';
import './home-controls.css';

function Control({ Icon, color, label, title, onClick }) {
  const reduce = useReducedMotion();
  return (
    <button
      type="button" aria-label={label} title={title}
      data-tooltip={title ? undefined : label}
      style={{ '--accent': color }}
      onClick={event => {
        event.stopPropagation();
        onClick();
      }}
    >
      <motion.span key={label}
        initial={reduce ? false : { opacity: 0, scale: 0.7, rotate: -12 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        <Icon size={14} strokeWidth={2.1} aria-hidden="true" />
      </motion.span>
    </button>
  );
}

export default function HomeControls({ status, performanceModes, gpuModes, mode, ModeIcon, summary, t, onHardware, onMode }) {
  const hardware = hardwareControls(status, performanceModes, gpuModes);
  const name = t(mode.labelKey);
  return (
    <div className="home-controls">
      {hardware.length > 0 && (
        <div role="group" aria-label={t('topbar.ghelperGroup')}>
          {hardware.map(item => (
            <Control key={item.kind} Icon={item.icon} color={item.color}
              label={t(item.label, { name: t(item.nameKey) })} onClick={onHardware} />
          ))}
        </div>
      )}
      <Control Icon={ModeIcon} color={mode.color} onClick={onMode}
        label={t('topbar.openMode', { name })} title={`${name} · ${summary}`} />
    </div>
  );
}
