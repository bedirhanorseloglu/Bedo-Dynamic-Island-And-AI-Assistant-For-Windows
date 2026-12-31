import React from 'react';
import './playback-motion.css';

// Matching vertices keep both halves continuous when playback reverses mid-transition.
export default function PlaybackGlyph({ playing }) {
  return (
    <svg className="playback-glyph" width="24" height="24" viewBox="0 0 24 24"
      aria-hidden="true" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d={playing ? 'M5 4 L9 4 L9 20 L5 20 Z' : 'M6 3 L13 7.2 L13 16.8 L6 21 Z'} />
      <path d={playing ? 'M15 4 L19 4 L19 20 L15 20 Z' : 'M13 7.2 L21 12 L21 12 L13 16.8 Z'} />
    </svg>
  );
}
