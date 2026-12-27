import React from 'react';
import MirrorStudio from './mirror/MirrorStudio';

export default function MirrorOverlay({ onClose, soundEnabled = true, roboAppearance }) {
  return (
    <MirrorStudio
      onClose={onClose}
      soundEnabled={soundEnabled}
      roboAppearance={roboAppearance}
    />
  );
}
