import React from 'react';
import MirrorStudio from './mirror/MirrorStudio';

export default function MirrorOverlay({ onClose, soundEnabled = true }) {
  return <MirrorStudio onClose={onClose} soundEnabled={soundEnabled} />;
}
