const knownModes = /^(turbo|silent|sessiz|balanced|dengeli|eco|eko|standard|standart|ultimate|optimized?|auto)$/i;
const groups = new Set(['mode', 'gpu', 'mic', 'backlight', 'touchpad', 'aura']);

export function ghelperPresentation(data, t) {
  const category = data.category;
  const label = groups.has(category) ? t('hud.gh.' + category) : data.label || 'G-Helper';
  const level = category === 'backlight' && Number.isInteger(data.level)
    ? Math.min(3, Math.max(0, data.level)) : null;
  let value = String(data.valueText || data.raw || '').trim();
  if (category === 'touchpad') value = value.replace(/^touchpad\s+(?=on$|off$)/i, '');
  if (category === 'mic' && typeof data.isMuted === 'boolean') {
    value = t(data.isMuted ? 'hud.muted' : 'hud.gh.on');
  } else if (level !== null) {
    value = t('hud.gh.level' + level);
  } else if (category === 'touchpad' && /^(açık|kapalı|on|off)$/i.test(value)) {
    value = t(/^(açık|on)$/i.test(value) ? 'hud.gh.on' : 'hud.kb.off');
  } else if (knownModes.test(value)) {
    if (category === 'mode' && [0, 1, 2].includes(data.modeIndex)) value = t('ghelper.perf.' + data.modeIndex);
    if (category === 'gpu' && [0, 1, 2, 3].includes(data.gpuIndex)) value = t('ghelper.gpu.' + data.gpuIndex);
  }
  const extra = level !== null ? 42 : 0;
  const width = category === 'aura' ? 264 : Math.min(340, Math.max(200, Math.ceil(78 + extra + label.length * 6.4 + value.length * 7.6)));
  return { label, value, level, width, height: 38 };
}
