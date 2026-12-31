import React, { useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { Activity, Calendar, FileText, Home, Music, Timer, UploadCloud } from 'lucide-react';
import { ModesDockIcon } from '../modes/ModeIcons.jsx';
import { dockTransit } from '../../island/dockMotion.mjs';
import './dock-tabs.css';

function RoboDockIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
      <rect x="1.5" y="3.5" width="15" height="11" rx="5.5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="7" y1="7" x2="7" y2="11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="11" y1="7" x2="11" y2="11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

const tabs = [
  ['home', 'home', Home],
  ['music', 'music', Music],
  ['drop', 'drop', UploadCloud],
  ['robo', 'robo', RoboDockIcon],
  ['timer', 'focus', Timer],
  ['sleep', 'modes', ModesDockIcon],
  ['notes', 'notes', FileText],
  ['cal', 'agenda', Calendar],
  ['perf', 'perf', Activity],
];

export const DOCK_TAB_COUNT = tabs.length;

const position = ({ left, width }) => ({
  width: width + 'px', transform: 'translateX(' + left + 'px)',
});

function offsetX(element) {
  const transform = getComputedStyle(element).transform;
  return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
}

export default function DockTabs({ activeTab, onSelect, visible, t }) {
  const navRef = useRef(null);
  const markerRef = useRef(null);
  const previous = useRef(null);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const nav = navRef.current;
    const marker = markerRef.current;
    const button = nav.querySelector('.is-active');
    if (!visible || !button) {
      previous.current = null;
      marker.classList.remove('is-visible');
      return;
    }

    function align() {
      if (!button.offsetWidth) return;
      const last = previous.current;
      const next = { left: button.offsetLeft, width: button.offsetWidth };
      const icons = Array.from(nav.querySelectorAll('button > svg'));
      const centers = icons.map(icon => {
        const btn = icon.parentElement;
        return nav.offsetLeft + btn.offsetLeft + btn.clientLeft + parseFloat(getComputedStyle(btn).paddingLeft);
      });
      const moving = last && last.activeTab !== activeTab && !reduced;
      const shift = moving ? last.navLeft - nav.offsetLeft : 0;
      const from = moving ? {
        left: offsetX(marker) + shift, width: parseFloat(getComputedStyle(marker).width),
      } : null;
      const transit = dockTransit(from, next, reduced);
      const deltas = transit ? icons.map((icon, i) => last.centers[i] + offsetX(icon) - centers[i]) : [];
      previous.current = { activeTab, navLeft: nav.offsetLeft, centers, ...next };
      if (!moving && last && last.left === next.left && last.width === next.width && !reduced) return;

      for (const element of [marker, ...icons]) {
        for (const animation of element.getAnimations()) {
          if (animation.id === 'dock-travel') animation.cancel();
        }
      }
      Object.assign(marker.style, position(next));
      marker.classList.add('is-visible');
      if (!transit) return;
      const timing = { id: 'dock-travel', duration: transit.duration, easing: 'cubic-bezier(.23,.82,.28,1)' };
      marker.animate([position(from), position(transit.middle), position(next)], timing);
      icons.forEach((icon, i) => {
        if (Math.abs(deltas[i]) < 1) return;
        icon.animate([{ transform: 'translateX(' + deltas[i] + 'px)' }, { transform: 'translateX(0)' }], timing);
      });
    }
    align();
    const observer = new ResizeObserver(align);
    observer.observe(nav);
    observer.observe(button);
    return () => observer.disconnect();
  }, [activeTab, visible, reduced]);

  return (
    <nav className="dock-tabs" ref={navRef} aria-label={t('dock.modesAria')}>
      <div ref={markerRef} className="dock-liquid-bubble" aria-hidden="true" />
      {tabs.map(([id, key, Icon]) => {
        const label = id === 'robo' ? 'Bedo' : t('dock.' + key);
        const active = activeTab === id;
        return (
          <button key={id} type="button" title={label} aria-label={label} aria-pressed={active}
            className={active ? 'dock-tab-btn is-active' : 'dock-tab-btn'}
            onClick={() => onSelect(id)}>
            <Icon size={14} strokeWidth={2} />
            {active && <span className="dock-tab-label">{label}</span>}
          </button>
        );
      })}
    </nav>
  );
}
