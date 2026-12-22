export const MODES_STORAGE_KEY = 'twocode-mode-preferences';
export const DEFAULT_MODE_ID = 'normal';

export const MODE_DEFINITIONS = [
  { id: 'normal', labelKey: 'mode.normal', icon: 'sun', color: '#e6eaf2', rules: [] },
  {
    id: 'focus',
    labelKey: 'mode.focus',
    icon: 'target',
    color: '#89b4ff',
    rules: ['focusGuard', 'muteNotifications', 'autoFocusTimer'],
  },
  {
    id: 'meeting',
    labelKey: 'mode.meeting',
    icon: 'video',
    color: '#c4b5fd',
    rules: ['keepScreenPrivate', 'pauseMedia', 'silenceBedo'],
  },
  {
    id: 'game',
    labelKey: 'mode.game',
    icon: 'gamepad',
    color: '#7dd3fc',
    rules: ['muteNotifications', 'silenceBedo', 'hideIslandInGame'],
  },
];

export const DEFAULT_RULES_BY_MODE = {
  focus: {
    focusGuard: true,
    muteNotifications: true,
    autoFocusTimer: false,
  },
  meeting: {
    keepScreenPrivate: true,
    pauseMedia: true,
    silenceBedo: true,
  },
  game: {
    muteNotifications: true,
    silenceBedo: true,
    hideIslandInGame: true,
  },
};

export const MODE_RULE_META = {
  focusGuard: {
    icon: 'shield',
    labelKey: 'modes.rule.focusGuard',
    subKey: 'modes.rule.focusGuardSubEmpty',
    settingsTab: 'focusguard',
  },
  muteNotifications: {
    icon: 'bellOff',
    labelKey: 'modes.rule.muteNotifications',
    subKey: 'modes.rule.muteNotificationsSub',
  },
  autoFocusTimer: {
    icon: 'timer',
    labelKey: 'modes.rule.autoFocusTimer',
    subKey: 'modes.rule.autoFocusTimerSub',
  },
  keepScreenPrivate: {
    icon: 'eyeOff',
    labelKey: 'modes.rule.keepScreenPrivate',
    subKey: 'modes.rule.keepScreenPrivateSub',
  },
  pauseMedia: {
    icon: 'pause',
    labelKey: 'modes.rule.pauseMedia',
    subKey: 'modes.rule.pauseMediaSub',
  },
  silenceBedo: {
    icon: 'micOff',
    labelKey: 'modes.rule.silenceBedo',
    subKey: 'modes.rule.silenceBedoSub',
  },
  hideIslandInGame: {
    icon: 'eyeOff',
    labelKey: 'modes.rule.hideIslandInGame',
    subKey: 'modes.rule.hideIslandInGameSub',
  },
};

const VALID_MODE_IDS = new Set(MODE_DEFINITIONS.map((m) => m.id));

const LEGACY_MODE_MAP = {
  work: 'focus',
  study: 'focus',
  game: 'game',
  serbest: 'normal',
  free: 'normal',
  sleep: 'normal',
  normal: 'normal',
  focus: 'focus',
  meeting: 'meeting',
};

export function createDefaultRulesByMode() {
  return {
    focus: { ...DEFAULT_RULES_BY_MODE.focus },
    meeting: { ...DEFAULT_RULES_BY_MODE.meeting },
    game: { ...DEFAULT_RULES_BY_MODE.game },
  };
}

export function normalizeModeId(raw) {
  if (typeof raw !== 'string') return DEFAULT_MODE_ID;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_MODE_ID;
  if (VALID_MODE_IDS.has(trimmed)) return trimmed;
  return LEGACY_MODE_MAP[trimmed.toLowerCase()] || DEFAULT_MODE_ID;
}

export function normalizeModePreferences(raw) {
  const defaults = createDefaultRulesByMode();
  if (!raw || typeof raw !== 'object') {
    return { activeMode: DEFAULT_MODE_ID, rulesByMode: defaults };
  }

  // Legacy format: { selectedModeName, modeToggles }
  if (!raw.rulesByMode && Object.prototype.hasOwnProperty.call(raw, 'selectedModeName')) {
    return {
      activeMode: normalizeModeId(raw.selectedModeName),
      rulesByMode: defaults,
    };
  }

  const activeMode = normalizeModeId(raw.activeMode);
  const rawRules = raw.rulesByMode && typeof raw.rulesByMode === 'object' ? raw.rulesByMode : {};
  const rulesByMode = createDefaultRulesByMode();

  for (const modeId of Object.keys(DEFAULT_RULES_BY_MODE)) {
    const candidate = rawRules[modeId];
    if (!candidate || typeof candidate !== 'object') continue;
    for (const key of Object.keys(DEFAULT_RULES_BY_MODE[modeId])) {
      if (typeof candidate[key] === 'boolean') {
        rulesByMode[modeId][key] = candidate[key];
      }
    }
  }

  return { activeMode, rulesByMode };
}

export function readModePreferences(storage = globalThis?.localStorage) {
  try {
    const serialized = storage?.getItem?.(MODES_STORAGE_KEY);
    if (!serialized) return normalizeModePreferences(null);
    return normalizeModePreferences(JSON.parse(serialized));
  } catch {
    return normalizeModePreferences(null);
  }
}

export function writeModePreferences(prefs, storage = globalThis?.localStorage) {
  try {
    const normalized = normalizeModePreferences(prefs);
    storage?.setItem?.(MODES_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage write errors in private/restricted environments.
  }
}

export function toggleModeRule(prefs, modeId, ruleKey) {
  const normalized = normalizeModePreferences(prefs);
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_RULES_BY_MODE, modeId)) {
    return normalized;
  }
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_RULES_BY_MODE[modeId], ruleKey)) {
    return normalized;
  }
  return {
    activeMode: normalized.activeMode,
    rulesByMode: {
      ...normalized.rulesByMode,
      [modeId]: {
        ...normalized.rulesByMode[modeId],
        [ruleKey]: !normalized.rulesByMode[modeId][ruleKey],
      },
    },
  };
}

export function getModeDefinition(modeId) {
  const normalized = normalizeModeId(modeId);
  return MODE_DEFINITIONS.find((m) => m.id === normalized) || MODE_DEFINITIONS[0];
}

export function getModeRuleSummary(modeId, rulesByMode) {
  const mode = getModeDefinition(modeId);
  if (mode.id === 'normal') return { enabled: 0, total: 0 };
  const rules = (rulesByMode && rulesByMode[mode.id]) || DEFAULT_RULES_BY_MODE[mode.id] || {};
  const enabled = mode.rules.reduce((count, key) => count + (rules[key] ? 1 : 0), 0);
  return { enabled, total: mode.rules.length };
}

export function getActiveModeRuleCount(activeMode, rulesByMode) {
  return getModeRuleSummary(activeMode, rulesByMode).enabled;
}

export function resolveEffectiveModeEffects(activeMode, rulesByMode) {
  const mode = normalizeModeId(activeMode);
  if (mode === 'normal') {
    return {
      isActiveMode: false,
      activeMode: 'normal',
      focusGuardActive: false,
      muteNotifications: false,
      suppressWindowsBanners: false,
      silenceBedo: false,
      hideIslandInGame: false,
      autoFocusTimer: false,
      pauseMediaOnEnter: false,
    };
  }

  const defaults = DEFAULT_RULES_BY_MODE[mode] || {};
  const rules = {
    ...defaults,
    ...(rulesByMode && typeof rulesByMode[mode] === 'object' ? rulesByMode[mode] : {}),
  };

  return {
    isActiveMode: true,
    activeMode: mode,
    focusGuardActive: mode === 'focus' && Boolean(rules.focusGuard),
    muteNotifications:
      (mode === 'focus' && Boolean(rules.muteNotifications)) ||
      (mode === 'meeting' && Boolean(rules.keepScreenPrivate)) ||
      (mode === 'game' && Boolean(rules.muteNotifications)),
    suppressWindowsBanners: mode === 'meeting' && Boolean(rules.keepScreenPrivate),
    silenceBedo:
      (mode === 'meeting' && Boolean(rules.silenceBedo)) ||
      (mode === 'game' && Boolean(rules.silenceBedo)),
    hideIslandInGame: mode === 'game' && Boolean(rules.hideIslandInGame),
    autoFocusTimer: mode === 'focus' && Boolean(rules.autoFocusTimer),
    pauseMediaOnEnter: mode === 'meeting' && Boolean(rules.pauseMedia),
  };
}

export function planModeTransition(prevEffects, nextEffects, runtime = {}, owned = {}) {
  const prev = prevEffects || resolveEffectiveModeEffects('normal', {});
  const next = nextEffects || resolveEffectiveModeEffects('normal', {});
  const nextOwned = {
    pausedBedo: Boolean(owned.pausedBedo),
    suppressedBanners: Boolean(owned.suppressedBanners),
    startedTimer: Boolean(owned.startedTimer),
  };
  const actions = {
    pauseMedia: false,
    setBedoPaused: null,
    setWindowsBannerSuppression: null,
    setTimerRunning: null,
  };

  // Never auto-resume media on exit.
  if (!prev.pauseMediaOnEnter && next.pauseMediaOnEnter && runtime.isMediaPlaying) {
    actions.pauseMedia = true;
  }

  if (!prev.silenceBedo && next.silenceBedo) {
    if (!runtime.isBedoPaused) {
      actions.setBedoPaused = true;
      nextOwned.pausedBedo = true;
    }
  } else if (prev.silenceBedo && !next.silenceBedo) {
    if (nextOwned.pausedBedo) {
      actions.setBedoPaused = false;
      nextOwned.pausedBedo = false;
    }
  }

  if (!prev.suppressWindowsBanners && next.suppressWindowsBanners) {
    if (!runtime.settingsSuppressWindowsBanners) {
      actions.setWindowsBannerSuppression = true;
      nextOwned.suppressedBanners = true;
    }
  } else if (prev.suppressWindowsBanners && !next.suppressWindowsBanners) {
    if (nextOwned.suppressedBanners) {
      actions.setWindowsBannerSuppression = false;
      nextOwned.suppressedBanners = false;
    }
  }

  if (!prev.autoFocusTimer && next.autoFocusTimer) {
    if (!runtime.isTimerRunning) {
      actions.setTimerRunning = true;
      nextOwned.startedTimer = true;
    }
  } else if (prev.autoFocusTimer && !next.autoFocusTimer) {
    if (nextOwned.startedTimer && runtime.isTimerRunning) {
      actions.setTimerRunning = false;
    }
    nextOwned.startedTimer = false;
  }

  return { actions, nextOwned };
}

function collectUniqueFocusGuardTargets(focusGuardApps, focusGuardCustom) {
  const seen = new Set();
  const list = [];
  const pushUnique = (item) => {
    const label = String(item || '').trim();
    if (!label) return;
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(label);
  };

  if (Array.isArray(focusGuardApps)) {
    for (const app of focusGuardApps) pushUnique(app);
  }
  if (typeof focusGuardCustom === 'string' && focusGuardCustom.trim()) {
    for (const term of focusGuardCustom.split(',')) {
      if (term.trim().length >= 2) pushUnique(term);
    }
  }

  return list;
}

export function countFocusGuardTargets(focusGuardApps, focusGuardCustom) {
  return collectUniqueFocusGuardTargets(focusGuardApps, focusGuardCustom).length;
}

export function formatFocusGuardTargetsPreview(focusGuardApps, focusGuardCustom, maxVisible = 3) {
  const list = collectUniqueFocusGuardTargets(focusGuardApps, focusGuardCustom);
  if (list.length === 0) return '';
  const limit = Math.max(1, Number(maxVisible) || 3);
  const visible = list.slice(0, limit).join(', ');
  const remaining = list.length - limit;
  return remaining > 0 ? `${visible} +${remaining}` : visible;
}

export function getNormalModeSettingsReset(settings) {
  const hasDndOrMutedNotifs =
    Boolean(settings?.doNotDisturb) || settings?.windowsNotifications === false;
  const hasFocusGuard = Boolean(settings?.focusGuardEnabled);

  if (!hasDndOrMutedNotifs && !hasFocusGuard) return null;

  const patch = { doNotDisturb: false, windowsNotifications: true };
  if (hasFocusGuard) {
    patch.focusGuardEnabled = false;
  }
  return patch;
}
