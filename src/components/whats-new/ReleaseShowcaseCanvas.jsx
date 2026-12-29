import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import '../../styles.css';
import BedoLogoMark from '../BedoLogoMark';
import {
  ControlCenterClockAppsScene,
  LiveLyricsTabJumpScene,
  NativeMemoryEfficiencyScene,
  NotesCanvasPeekScene,
} from './Release1015Scenes';
import './release-showcase-canvas.css';

const SLIDES = [
  {
    id: 'live-lyrics-tab-jump',
    title: 'Live Lyrics & Instant Tab Jump',
    subtitle: 'Time-synced lyrics, fluid cover transitions, and one-tap browser tab jump.',
    Scene: LiveLyricsTabJumpScene,
  },
  {
    id: 'control-center-clock-apps',
    title: 'Control Center, Clock & All Apps',
    subtitle: 'Liquid Glass volume control, clean HUD, Clock Studio, and All Apps.',
    Scene: ControlCenterClockAppsScene,
  },
  {
    id: 'notes-canvas-peek',
    title: 'Notes Canvas, Depth Stack & Peek',
    subtitle: 'AI-powered Liquid Glass Notes, Bedo-origin notifications, and Peek.',
    Scene: NotesCanvasPeekScene,
  },
  {
    id: 'native-memory-efficiency',
    title: 'Compact Focus & Lighter Engine',
    subtitle: 'New native watcher, ultra-low memory footprint, and compact Focus bar.',
    Scene: NativeMemoryEfficiencyScene,
  },
];

export default function ReleaseShowcaseCanvas() {
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    window.__SET_SHOWCASE_SLIDE__ = (idx) => {
      const safe = ((Number(idx) || 0) % SLIDES.length + SLIDES.length) % SLIDES.length;
      setSlideIdx(safe);
    };
    return () => {
      delete window.__SET_SHOWCASE_SLIDE__;
    };
  }, []);

  const current = SLIDES[slideIdx];
  const ActiveScene = current.Scene;

  return (
    <div className="rsc-root">
      <div className="rsc-ambient-top" />
      <div className="rsc-card">
        <div className="rsc-header">
          <div className="rsc-brand">
            <BedoLogoMark size={20} />
            <span className="rsc-brand-name">Bedo</span>
            <span className="rsc-version-pill">v1.0.15</span>
          </div>

          <div className="rsc-pips">
            {SLIDES.map((s, idx) => (
              <span
                key={s.id}
                className={`rsc-pip ${idx === slideIdx ? 'is-active' : idx < slideIdx ? 'is-done' : ''}`}
              />
            ))}
          </div>
        </div>

        <div className="rsc-viewport">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              className="rsc-scene-zoom"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <ActiveScene outfit="None" seasonalOutfits={false} />
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="rsc-footer">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              className="rsc-copy"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              <h1 className="rsc-title">{current.title}</h1>
              <p className="rsc-subtitle">{current.subtitle}</p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
