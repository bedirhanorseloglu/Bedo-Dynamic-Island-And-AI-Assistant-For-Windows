import { MODE_DEFINITIONS } from './modesState.mjs';

// Aim at the selected segment, relative to Bedo in the middle of the island.
export function modeLean(previous, next) {
  if (previous === next || !MODE_DEFINITIONS.some(mode => mode.id === previous)) return 0;
  const index = MODE_DEFINITIONS.findIndex(mode => mode.id === next);
  if (index < 0) return 0;
  return (index - (MODE_DEFINITIONS.length - 1) / 2) * 2;
}

export function restrictionActionKey(dnd, notificationsOff, focusGuard) {
  const actions = [
    dnd && 'modes.clearDnd',
    notificationsOff && 'modes.clearMutedNotifs',
    focusGuard && 'modes.clearFocusGuard',
  ].filter(Boolean);
  return actions.length > 1 ? 'modes.clearAll' : actions[0] ?? null;
}
