import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileText,
  Globe,
  LayoutGrid,
  Music2,
  Pencil,
  Settings,
  Volume2,
} from 'lucide-react';
import RoboEyes from '../../RoboEyes';
import './release-1015-scenes.css';

const SPRING = { type: 'spring', stiffness: 360, damping: 28, mass: 0.9 };

/**
 * 1:1 Scene: Live Synchronized Lyrics & Direct Browser Tab Jump
 */
export function LiveLyricsTabJumpScene({ outfit, seasonalOutfits }) {
  const lines = [
    { active: 'Midnight city lights drift slow', next: 'Shadows dancing on the glass' },
    { active: 'Shadows dancing on the glass', next: 'Every beat pulls back the night' },
    { active: 'Every beat pulls back the night', next: 'Quiet glow above the screen' },
  ];
  const [lineIdx, setLineIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setLineIdx((prev) => (prev + 1) % lines.length);
    }, 1850);
    return () => clearInterval(id);
  }, []);

  const current = lines[lineIdx];

  return (
    <div className="wn15-frame wn15-music-stage" aria-hidden="true">
      <div className="wn15-ambient-glow" />
      <div className="wn15-island-card wn15-music-card">
        <div className="wn15-cover-wrap">
          <div className="wn15-cover-art">
            <Music2 size={18} strokeWidth={2} />
          </div>
          <span className="wn15-tab-pill">
            <Globe size={9} strokeWidth={2.2} />
            <span>YouTube</span>
          </span>
        </div>

        <div className="wn15-lyrics-col">
          <div className="wn15-track-head">
            <span className="wn15-track-title">Midnight Echo</span>
            <div className="wn15-mini-eyes">
              <RoboEyes
                mood="happy"
                active={true}
                trackCursor={false}
                blinkingEnabled={true}
                outfit={outfit || 'None'}
                seasonalOutfits={seasonalOutfits}
                size="small"
              />
            </div>
          </div>

          <div className="wn15-lyrics-viewport">
            <AnimatePresence mode="wait">
              <motion.div
                key={lineIdx}
                className="wn15-lyrics-pair"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="wn15-lyric-primary">{current.active}</div>
                <div className="wn15-lyric-secondary">{current.next}</div>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="wn15-progress-track">
            <motion.div
              className="wn15-progress-fill"
              animate={{ width: `${34 + lineIdx * 24}%` }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 1:1 Scene: Control Center Popover, Clock Studio & All Apps
 */
export function ControlCenterClockAppsScene({ outfit, seasonalOutfits }) {
  const [phase, setPhase] = useState(0); // 0: Control Center, 1: Clock Studio

  useEffect(() => {
    const id = setInterval(() => {
      setPhase((prev) => (prev + 1) % 2);
    }, 2400);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="wn15-frame" aria-hidden="true">
      <AnimatePresence mode="popLayout">
        {phase === 0 ? (
          <motion.div
            key="cc"
            className="wn15-cc-popover"
            initial={{ opacity: 0, scale: 0.95, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={SPRING}
          >
            <div className="wn15-vol-slider">
              <motion.div
                className="wn15-vol-fill"
                animate={{ width: ['44%', '78%', '64%'] }}
                transition={{ duration: 2.1, ease: 'easeInOut' }}
              />
              <span className="wn15-vol-icon">
                <Volume2 size={12} strokeWidth={2.2} />
              </span>
              <span className="wn15-vol-pct">72%</span>
            </div>

            <div className="wn15-cc-grid">
              <div className="wn15-cc-tile is-active">
                <LayoutGrid size={12} strokeWidth={2} />
                <span>Apps</span>
              </div>
              <div className="wn15-cc-tile">
                <Pencil size={12} strokeWidth={2} />
                <span>Clock</span>
              </div>
              <div className="wn15-cc-tile">
                <Settings size={12} strokeWidth={2} />
                <span>Settings</span>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="clock"
            className="wn15-clock-studio"
            initial={{ opacity: 0, scale: 0.95, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={SPRING}
          >
            <div className="wn15-clock-top">
              <div className="wn15-clock-numerals">18:55</div>
              <div className="wn15-mini-eyes">
                <RoboEyes
                  mood="normal"
                  active={true}
                  trackCursor={false}
                  blinkingEnabled={true}
                  outfit={outfit || 'None'}
                  seasonalOutfits={seasonalOutfits}
                  size="small"
                />
              </div>
            </div>
            <div className="wn15-clock-swatches">
              <span className="wn15-swatch is-selected" style={{ background: '#ffffff' }} />
              <span className="wn15-swatch" style={{ background: '#7dd3fc' }} />
              <span className="wn15-swatch" style={{ background: '#c4b5fd' }} />
              <span className="wn15-swatch" style={{ background: '#fda4af' }} />
              <span className="wn15-font-chip">SF Pro</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * 1:1 Scene: Liquid Glass Notes Canvas & Bedo-Origin Notification Depth Stack
 */
export function NotesCanvasPeekScene({ outfit, seasonalOutfits }) {
  const [showNotif, setShowNotif] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setShowNotif((prev) => !prev);
    }, 2400);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="wn15-frame" aria-hidden="true">
      <AnimatePresence mode="popLayout">
        {!showNotif ? (
          <motion.div
            key="notes"
            className="wn15-notes-card"
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={SPRING}
          >
            <div className="wn15-notes-head">
              <span className="wn15-notes-dot" />
              <span className="wn15-notes-title">Release Notes</span>
              <span className="wn15-notes-ai-pill">
                <FileText size={10} strokeWidth={2.2} />
                <span>AI</span>
              </span>
            </div>
            <div className="wn15-notes-body">
              Liquid Glass canvas with instant summary, attachments &amp; accents.
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="notif"
            className="wn15-notif-stack"
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={SPRING}
          >
            <div className="wn15-notif-primary">
              <div className="wn15-mini-eyes">
                <RoboEyes
                  mood="happy"
                  active={true}
                  trackCursor={false}
                  blinkingEnabled={true}
                  outfit={outfit || 'None'}
                  seasonalOutfits={seasonalOutfits}
                  size="small"
                />
              </div>
              <div className="wn15-notif-text">
                <span className="wn15-notif-app">Messages</span>
                <span className="wn15-notif-msg">Ready for launch at 19:00?</span>
              </div>
              <span className="wn15-notif-time">now</span>
            </div>
            <div className="wn15-notif-depth-1" />
            <div className="wn15-notif-depth-2" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * 1:1 Scene: Compact Focus Bar & Native Memory Efficiency
 */
export function NativeMemoryEfficiencyScene({ outfit, seasonalOutfits }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setTick((prev) => (prev + 1) % 3);
    }, 1500);
    return () => clearInterval(id);
  }, []);

  const times = ['24:18', '24:17', '24:16'];
  const dashOffset = 10 + tick * 3;

  return (
    <div className="wn15-frame wn15-focus-stage" aria-hidden="true">
      <div className="wn15-focus-pill">
        <div className="wn15-focus-left">
          <svg width="16" height="16" viewBox="0 0 18 18" className="wn15-focus-ring">
            <circle cx="9" cy="9" r="6.5" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
            <circle
              cx="9"
              cy="9"
              r="6.5"
              fill="none"
              stroke="#60a5fa"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="40.84"
              strokeDashoffset={dashOffset}
              transform="rotate(-90 9 9)"
            />
          </svg>
          <span className="wn15-focus-time">{times[tick]}</span>
        </div>

        <div className="wn15-mini-eyes">
          <RoboEyes
            mood="normal"
            active={true}
            trackCursor={false}
            blinkingEnabled={true}
            outfit={outfit || 'None'}
            seasonalOutfits={seasonalOutfits}
            size="small"
          />
        </div>

        <div className="wn15-focus-media">
          <Music2 size={11} strokeWidth={2.2} />
          <span>Lo-Fi</span>
        </div>
      </div>

      <div className="wn15-efficiency-strip">
        <span className="wn15-eff-dot" />
        <span>Native Engine · Ultra-Low Memory</span>
      </div>
    </div>
  );
}
