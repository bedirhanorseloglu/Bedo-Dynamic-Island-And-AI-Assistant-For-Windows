import React from 'react';
import './appleMusic.css';

/**
 * Renders a translucent, bottom-up ambient album-art glow anchored behind the
 * expanded Dynamic Island dock when the Music tab is active. Preserves the
 * shell's native Liquid Glass transparency by using a vertical fade mask and
 * low opacity instead of an opaque backdrop scrim.
 */
export default function MusicAmbientDock({ active, thumbnail, isPlaying }) {
  if (!active || !thumbnail) return null;

  return (
    <div
      className={`music-ambient-dock ${isPlaying ? 'is-playing' : 'is-paused'}`}
      aria-hidden="true"
    >
      <img
        src={thumbnail}
        alt=""
        className="music-ambient-dock-img"
      />
      <div className="music-ambient-dock-tint" />
    </div>
  );
}
