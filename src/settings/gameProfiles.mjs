const balanced = {
  gameOptHideIsland: true,
  gameOptPauseAnimations: true,
  gameOptDisableBlur: true,
  gameOptPauseBackgroundPolling: true,
  gameOptPauseBedoVoice: false,
  gameOptAllowHudAndNotifs: true,
  gameOptDeepHideWindow: false,
};

export const gameProfiles = {
  light: { ...balanced, gameOptHideIsland: false, gameOptDisableBlur: false },
  balanced,
  maxfps: { ...balanced, gameOptPauseBedoVoice: true, gameOptAllowHudAndNotifs: false, gameOptDeepHideWindow: true },
};

export function gameOptions(settings) {
  return Object.fromEntries(Object.entries(balanced).map(([key, fallback]) =>
    [key, fallback ? settings[key] !== false : settings[key] === true]));
}

export function activeGameProfile(options) {
  return Object.keys(gameProfiles).find(id =>
    Object.entries(gameProfiles[id]).every(([key, value]) => options[key] === value)) ?? 'custom';
}

export function gamePreviewMode(settings, scene) {
  const active = scene !== 'desktop' && settings.gameOptEnabled !== false;
  const options = gameOptions(settings);
  if (scene === 'brightness' && (!active || options.gameOptAllowHudAndNotifs)) return 'hud';
  return active && (options.gameOptHideIsland || options.gameOptDeepHideWindow) ? 'hidden' : 'idle';
}
