// Windows and G-Helper can report the same toggle in either order.
// Keep the state sync separate from the decision to present a HUD.
export function createMicrophoneHud() {
  let lastMuted;
  let lastAt = -Infinity;
  return (hud, now = Date.now()) => {
    const system = hud.type === 'mic-mute';
    if (!system && !(hud.type === 'ghelper' && hud.ghelper?.category === 'mic')) return hud;
    const muted = system ? hud.muted : hud.ghelper.isMuted;
    if (hud.isInit || typeof muted !== 'boolean') return null;
    if (muted === lastMuted && now - lastAt < 700) return null;
    lastMuted = muted;
    lastAt = now;
    return system ? {
      type: 'ghelper',
      ghelper: { category: 'mic', icon: muted ? 'mic-mute' : 'mic', isMuted: muted },
    } : hud;
  };
}
