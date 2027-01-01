import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, ChevronLeft, MoreHorizontal, Plus, Sun } from 'lucide-react';
import DockTabs from '../island/DockTabs';
import '../../styles/island-components.css';
import RoboEyes from '../../RoboEyes';
import { useModeGesture } from '../modes/useModeGesture';
import { LanguageProvider, createTranslator } from '../../i18n';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import './real-island-showcase.css';

/**
 * Rich offline SVG album artwork data URIs so MusicTabView & FocusCompactBar
 * render authentic, crisp album covers with zero network dependency.
 */
export const DEMO_COVER_AURORA = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1e1b4b"/>
        <stop offset="48%" stop-color="#4c1d95"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
      <radialGradient id="glow1" cx="30%" cy="28%" r="55%">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.9"/>
        <stop offset="60%" stop-color="#818cf8" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="#1e1b4b" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="glow2" cx="76%" cy="74%" r="52%">
        <stop offset="0%" stop-color="#f472b6" stop-opacity="0.85"/>
        <stop offset="55%" stop-color="#a855f7" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="240" height="240" fill="url(#bg)"/>
    <rect width="240" height="240" fill="url(#glow1)"/>
    <rect width="240" height="240" fill="url(#glow2)"/>
    <circle cx="120" cy="118" r="56" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <circle cx="120" cy="118" r="36" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.34)" stroke-width="1.5"/>
    <circle cx="120" cy="118" r="10" fill="rgba(255,255,255,0.88)"/>
  </svg>`
)}`;

export const DEMO_COVER_SUNSET = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
    <defs>
      <linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#7c2d12"/>
        <stop offset="52%" stop-color="#db2777"/>
        <stop offset="100%" stop-color="#1e1b4b"/>
      </linearGradient>
      <radialGradient id="sun" cx="50%" cy="44%" r="42%">
        <stop offset="0%" stop-color="#fde68a" stop-opacity="0.96"/>
        <stop offset="55%" stop-color="#fb923c" stop-opacity="0.5"/>
        <stop offset="100%" stop-color="#db2777" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="240" height="240" fill="url(#sbg)"/>
    <rect width="240" height="240" fill="url(#sun)"/>
    <path d="M0 172 Q60 152 120 170 T240 164 L240 240 L0 240 Z" fill="rgba(15,23,42,0.52)"/>
  </svg>`
)}`;

export function ShowcaseCursor({ x = 0, y = 0, clicking = false, visible = true }) {
  if (!visible) return null;
  return (
    <motion.div
      className="ris-cursor"
      animate={{ x, y, scale: clicking ? 0.88 : 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.7 }}
      aria-hidden="true"
    >
      <AnimatePresence>
        {clicking && (
          <motion.span
            key="ripple"
            className="ris-cursor-ripple"
            initial={{ scale: 0.4, opacity: 0.9 }}
            animate={{ scale: 1.55, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </AnimatePresence>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
        <path
          d="M5.5 3.2L18.6 13.1L12.4 14.1L9.6 20.1L5.5 3.2Z"
          fill="#ffffff"
          stroke="#0b0d14"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    </motion.div>
  );
}

/**
 * Responsive 1:1 viewport that scales the real Dynamic Island shell cleanly
 * to fit any What's New card, modal, or GIF capture canvas with exact proportions.
 */
export function RealIslandShowcaseHost({
  designWidth = 650,
  designHeight = 290,
  centered = false,
  lightBackdrop = false,
  ambientRgb = '110, 142, 185',
  langCode = 'tr',
  badge = null,
  children,
}) {
  const containerRef = useRef(null);
  const [scale, setScale] = useState(0.76);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const update = () => {
      const rect = { width: el.clientWidth, height: el.clientHeight };
      if (!rect.width || !rect.height) return;
      const padX = 24;
      const padY = centered ? 20 : 14;
      const sx = (rect.width - padX) / designWidth;
      const sy = (rect.height - padY) / designHeight;
      setScale(Math.max(0.01, Math.min(1.12, Math.min(sx, sy))));
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [designWidth, designHeight, centered]);

  return (
    <LanguageProvider language={langCode}>
      <div
        ref={containerRef}
        className={`ris-stage ${centered ? 'is-centered' : ''} ${lightBackdrop ? 'is-light-backdrop' : ''}`}
        style={{ '--ris-ambient-rgb': ambientRgb }}
        aria-hidden="true"
      >
        <div
          className="ris-scale-anchor"
          style={{
            width: `${designWidth}px`,
            height: `${designHeight}px`,
            transform: `scale(${scale})`,
          }}
        >
          {children}
        </div>
        {badge && (
          <div className="ris-scene-badge">
            <span className="ris-scene-badge-dot" />
            <span>{badge}</span>
          </div>
        )}
      </div>
    </LanguageProvider>
  );
}

/**
 * Exact 1:1 replica of Bedo's expanded Dynamic Island chrome:
 * `.notch-morph-shell.state-expanded` + `.layer-expanded` + `.island-topbar`
 * + `.island-main > .tab-viewport` + `.island-dock`.
 */
export function RealExpandedIsland({
  activeTab = 'home',
  activeMode = null,
  appsOverlay = null,
  mirrorOverlay = null,
  bodyColor = 'Night',
  eyeColorHex = '#ffffff',
  isCustomizingClock = false,
  musicAccentRgb = '110, 142, 185',
  musicAccentHex = '#6e8eb9',
  hasCoverColor = false,
  roboMood = 'normal',
  blinkingEnabled = true,
  countryCode = 'AUTO',
  outfit = 'None',
  seasonalOutfits = false,
  showMenuOpen = false,
  overflowVisible = false,
  isLight = false,
  langCode = 'tr',
  menuSlot = null,
  topbarExtra = null,
  shellPreview = null,
  overlay = null,
  children,
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const modeCenterRef = useModeGesture(activeTab === 'sleep' ? activeMode : null);
  const resolvedRobo = useMemo(
    () => resolveRoboAppearance({ outfit, seasonalOutfits, bodyColor, eyeColorHex }),
    [outfit, seasonalOutfits, bodyColor, eyeColorHex]
  );

  return (
    <div
      data-theme={isLight ? 'light' : 'dark'}
      data-motion={shellPreview?.motion}
      className={`notch-morph-shell mode-${activeTab} ${shellPreview?.classes ?? 'state-expanded style-attached size-normal'} ${
        hasCoverColor ? 'has-cover-color' : ''
      } ${isCustomizingClock ? 'customizing-clock' : ''} ${
        overflowVisible ? 'is-showcase-overflow' : ''
      }`}
      style={{
        ...resolvedRobo.cssVars,
        '--island-bg-opacity': isLight ? '0.86' : '0.96',
        '--music-accent-rgb': musicAccentRgb,
        '--music-accent-hex': musicAccentHex,
        ...shellPreview?.style,
      }}
    >
      {shellPreview?.idleLayer ?? <div className="morph-layer layer-expanded is-visible">
        <header className="island-topbar">
          <div className="topbar-left">
            {appsOverlay || mirrorOverlay ? (
              <button type="button" className="topbar-apps-back-btn" onClick={(appsOverlay || mirrorOverlay).onClose}>
                <ChevronLeft size={13} strokeWidth={2.5} />
                <span>{t(mirrorOverlay ? 'live.mirror' : 'allApps.title')}</span>
              </button>
            ) : <span className="ris-topbar-battery">
              <svg width="18" height="10" viewBox="0 0 18 10" fill="none">
                <rect x="0.75" y="0.75" width="14" height="8.5" rx="2.3" stroke="rgba(255,255,255,0.68)" strokeWidth="1.35" />
                <rect x="2.25" y="2.25" width="9.4" height="5.5" rx="1.2" fill="#30D158" />
                <path d="M16.2 3.3V6.7" stroke="rgba(255,255,255,0.68)" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              <span>84%</span>
            </span>}
            {!appsOverlay && !mirrorOverlay && topbarExtra}
          </div>

          <div className="topbar-center" ref={modeCenterRef}>
            <RoboEyes
              mood={roboMood}
              active={true}
              trackCursor={false}
              blinkingEnabled={blinkingEnabled}
              countryCode={countryCode}
              outfit={outfit || 'None'}
              seasonalOutfits={seasonalOutfits}
              size="small"
            />
          </div>

          <div className="topbar-right">
            {appsOverlay ? (
              <button type="button" className="topbar-apps-manage-btn" onClick={appsOverlay.onManageApps}
                aria-label={t('allApps.manageApps')}><Plus size={14} strokeWidth={2.3} /></button>
            ) : activeTab === 'home' && <button type="button" className="topbar-mode-btn" style={{ '--mode-color': '#60a5fa' }} tabIndex={-1}>
              <Sun size={13} strokeWidth={2.2} />
            </button>}
            <button type="button" className="topbar-notifications-btn" tabIndex={-1}>
              <Bell size={13} strokeWidth={2} />
            </button>
            <button
              type="button"
              className={`topbar-dots-btn ${showMenuOpen ? 'is-open' : ''}`}
              tabIndex={-1}
            >
              <MoreHorizontal size={15} />
            </button>
          </div>

          {menuSlot}
        </header>

        {overlay || appsOverlay || mirrorOverlay ? (overlay ?? children) : <>
        <main className="island-body">
          <div className="tab-stage-enter">{children}</div>
        </main>

        <footer className="island-dock">
          <DockTabs visible activeTab={activeTab} t={t} onSelect={() => {}} />
        </footer>
        </>}
      </div>}
    </div>
  );
}
