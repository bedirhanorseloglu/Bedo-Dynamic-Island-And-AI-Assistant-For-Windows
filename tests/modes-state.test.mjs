import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MODE_ID,
  DEFAULT_RULES_BY_MODE,
  MODES_STORAGE_KEY,
  countFocusGuardTargets,
  formatFocusGuardTargetsPreview,
  getActiveModeRuleCount,
  getModeRuleSummary,
  getNormalModeSettingsReset,
  normalizeModeId,
  normalizeModePreferences,
  planModeTransition,
  readModePreferences,
  resolveEffectiveModeEffects,
  toggleModeRule,
  writeModePreferences,
} from '../src/modes/modesState.mjs';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

test('default preferences start on normal with autoFocusTimer off and other active rules on', () => {
  const prefs = normalizeModePreferences(null);
  assert.equal(prefs.activeMode, DEFAULT_MODE_ID);
  assert.equal(prefs.activeMode, 'normal');
  assert.deepEqual(prefs.rulesByMode, DEFAULT_RULES_BY_MODE);
  assert.equal(prefs.rulesByMode.focus.autoFocusTimer, false);
  assert.equal(prefs.rulesByMode.focus.focusGuard, true);
  assert.equal(prefs.rulesByMode.focus.muteNotifications, true);
  assert.equal(prefs.rulesByMode.meeting.keepScreenPrivate, true);
  assert.equal(prefs.rulesByMode.meeting.pauseMedia, true);
  assert.equal(prefs.rulesByMode.meeting.silenceBedo, true);
  assert.equal(prefs.rulesByMode.game.muteNotifications, true);
  assert.equal(prefs.rulesByMode.game.silenceBedo, true);
  assert.equal(prefs.rulesByMode.game.hideIslandInGame, true);
});

test('normalizeModeId and legacy migration map old mode names cleanly', () => {
  assert.equal(normalizeModeId('Work'), 'focus');
  assert.equal(normalizeModeId('Study'), 'focus');
  assert.equal(normalizeModeId('Game'), 'game');
  assert.equal(normalizeModeId('Serbest'), 'normal');
  assert.equal(normalizeModeId('Sleep'), 'normal');
  assert.equal(normalizeModeId('unknown'), 'normal');
  assert.equal(normalizeModeId(''), 'normal');

  const migrated = normalizeModePreferences({
    selectedModeName: 'Work',
    modeToggles: { blockSocial: true, onlyClaude: true, keepMusic: false },
  });
  assert.equal(migrated.activeMode, 'focus');
  assert.deepEqual(migrated.rulesByMode, DEFAULT_RULES_BY_MODE);
  assert.equal('onlyClaude' in migrated.rulesByMode.focus, false);
  assert.equal('keepMusic' in migrated.rulesByMode.focus, false);

  const migratedSleep = normalizeModePreferences({
    selectedModeName: 'Sleep',
    modeToggles: { blockSocial: true },
  });
  assert.equal(migratedSleep.activeMode, 'normal');
});

test('per-mode rule toggles persist independently across mode switches', () => {
  const storage = createMemoryStorage();
  let prefs = readModePreferences(storage);
  prefs = { ...prefs, activeMode: 'focus' };
  prefs = toggleModeRule(prefs, 'focus', 'autoFocusTimer');
  writeModePreferences(prefs, storage);

  // Switch to normal and back to focus
  const toNormal = { ...readModePreferences(storage), activeMode: 'normal' };
  writeModePreferences(toNormal, storage);

  const reloaded = readModePreferences(storage);
  assert.equal(reloaded.activeMode, 'normal');
  assert.equal(reloaded.rulesByMode.focus.autoFocusTimer, true);
  assert.equal(reloaded.rulesByMode.meeting.pauseMedia, true);
  assert.equal(getActiveModeRuleCount('normal', reloaded.rulesByMode), 0);
  assert.equal(getActiveModeRuleCount('focus', reloaded.rulesByMode), 3);

  const raw = JSON.parse(storage.getItem(MODES_STORAGE_KEY));
  assert.equal(raw.rulesByMode.focus.autoFocusTimer, true);
});

test('resolveEffectiveModeEffects derives exact flags per mode and rule state', () => {
  const normal = resolveEffectiveModeEffects('normal', DEFAULT_RULES_BY_MODE);
  assert.equal(normal.isActiveMode, false);
  assert.equal(normal.focusGuardActive, false);
  assert.equal(normal.muteNotifications, false);
  assert.equal(normal.suppressWindowsBanners, false);
  assert.equal(normal.silenceBedo, false);
  assert.equal(normal.hideIslandInGame, false);
  assert.equal(normal.autoFocusTimer, false);
  assert.equal(normal.pauseMediaOnEnter, false);

  const focus = resolveEffectiveModeEffects('focus', DEFAULT_RULES_BY_MODE);
  assert.equal(focus.isActiveMode, true);
  assert.equal(focus.focusGuardActive, true);
  assert.equal(focus.muteNotifications, true);
  assert.equal(focus.autoFocusTimer, false);
  assert.equal(focus.suppressWindowsBanners, false);

  const meeting = resolveEffectiveModeEffects('meeting', DEFAULT_RULES_BY_MODE);
  assert.equal(meeting.suppressWindowsBanners, true);
  assert.equal(meeting.muteNotifications, true);
  assert.equal(meeting.pauseMediaOnEnter, true);
  assert.equal(meeting.silenceBedo, true);
  assert.equal(meeting.hideIslandInGame, false);

  const game = resolveEffectiveModeEffects('game', {
    ...DEFAULT_RULES_BY_MODE,
    game: { muteNotifications: true, silenceBedo: false, hideIslandInGame: true },
  });
  assert.equal(game.muteNotifications, true);
  assert.equal(game.silenceBedo, false);
  assert.equal(game.hideIslandInGame, true);
  assert.equal(game.suppressWindowsBanners, false);
});

test('planModeTransition pauses media, Bedo, and banners on meeting enter and restores safely on exit', () => {
  const normal = resolveEffectiveModeEffects('normal', DEFAULT_RULES_BY_MODE);
  const meeting = resolveEffectiveModeEffects('meeting', DEFAULT_RULES_BY_MODE);

  const enter = planModeTransition(
    normal,
    meeting,
    {
      isMediaPlaying: true,
      isBedoPaused: false,
      isTimerRunning: false,
      settingsSuppressWindowsBanners: false,
    },
    { pausedBedo: false, suppressedBanners: false, startedTimer: false }
  );
  assert.equal(enter.actions.pauseMedia, true);
  assert.equal(enter.actions.setBedoPaused, true);
  assert.equal(enter.actions.setWindowsBannerSuppression, true);
  assert.deepEqual(enter.nextOwned, {
    pausedBedo: true,
    suppressedBanners: true,
    startedTimer: false,
  });

  const exit = planModeTransition(
    meeting,
    normal,
    {
      isMediaPlaying: false,
      isBedoPaused: true,
      isTimerRunning: false,
      settingsSuppressWindowsBanners: false,
    },
    enter.nextOwned
  );
  assert.equal(exit.actions.pauseMedia, false);
  assert.equal(exit.actions.setBedoPaused, false);
  assert.equal(exit.actions.setWindowsBannerSuppression, false);
  assert.deepEqual(exit.nextOwned, {
    pausedBedo: false,
    suppressedBanners: false,
    startedTimer: false,
  });
});

test('planModeTransition never overrides user manual Bedo pause or banner suppression settings', () => {
  const normal = resolveEffectiveModeEffects('normal', DEFAULT_RULES_BY_MODE);
  const meeting = resolveEffectiveModeEffects('meeting', DEFAULT_RULES_BY_MODE);

  const enter = planModeTransition(
    normal,
    meeting,
    {
      isMediaPlaying: false,
      isBedoPaused: true,
      isTimerRunning: false,
      settingsSuppressWindowsBanners: true,
    },
    { pausedBedo: false, suppressedBanners: false, startedTimer: false }
  );
  assert.equal(enter.actions.pauseMedia, false);
  assert.equal(enter.actions.setBedoPaused, null);
  assert.equal(enter.actions.setWindowsBannerSuppression, null);
  assert.deepEqual(enter.nextOwned, {
    pausedBedo: false,
    suppressedBanners: false,
    startedTimer: false,
  });

  const exit = planModeTransition(meeting, normal, {}, enter.nextOwned);
  assert.equal(exit.actions.setBedoPaused, null);
  assert.equal(exit.actions.setWindowsBannerSuppression, null);
});

test('planModeTransition switching meeting to game keeps Bedo paused and restores banners only', () => {
  const meeting = resolveEffectiveModeEffects('meeting', DEFAULT_RULES_BY_MODE);
  const game = resolveEffectiveModeEffects('game', DEFAULT_RULES_BY_MODE);

  const transition = planModeTransition(
    meeting,
    game,
    {
      isMediaPlaying: false,
      isBedoPaused: true,
      isTimerRunning: false,
      settingsSuppressWindowsBanners: false,
    },
    { pausedBedo: true, suppressedBanners: true, startedTimer: false }
  );
  assert.equal(transition.actions.setBedoPaused, null);
  assert.equal(transition.actions.setWindowsBannerSuppression, false);
  assert.equal(transition.nextOwned.pausedBedo, true);
  assert.equal(transition.nextOwned.suppressedBanners, false);
});

test('planModeTransition handles autoFocusTimer safely', () => {
  const normal = resolveEffectiveModeEffects('normal', DEFAULT_RULES_BY_MODE);
  const focusAuto = resolveEffectiveModeEffects('focus', {
    ...DEFAULT_RULES_BY_MODE,
    focus: { ...DEFAULT_RULES_BY_MODE.focus, autoFocusTimer: true },
  });

  const enter = planModeTransition(
    normal,
    focusAuto,
    { isTimerRunning: false },
    { pausedBedo: false, suppressedBanners: false, startedTimer: false }
  );
  assert.equal(enter.actions.setTimerRunning, true);
  assert.equal(enter.nextOwned.startedTimer, true);

  const exit = planModeTransition(
    focusAuto,
    normal,
    { isTimerRunning: true },
    enter.nextOwned
  );
  assert.equal(exit.actions.setTimerRunning, false);
  assert.equal(exit.nextOwned.startedTimer, false);

  // If timer was already running before entering, do not stop it on exit
  const enterRunning = planModeTransition(
    normal,
    focusAuto,
    { isTimerRunning: true },
    { pausedBedo: false, suppressedBanners: false, startedTimer: false }
  );
  assert.equal(enterRunning.actions.setTimerRunning, null);
  assert.equal(enterRunning.nextOwned.startedTimer, false);

  const exitRunning = planModeTransition(
    focusAuto,
    normal,
    { isTimerRunning: true },
    enterRunning.nextOwned
  );
  assert.equal(exitRunning.actions.setTimerRunning, null);
});

test('formatFocusGuardTargetsPreview handles empty, <=3, >3, duplicates, and custom terms', () => {
  assert.equal(formatFocusGuardTargetsPreview([], ''), '');
  assert.equal(
    formatFocusGuardTargetsPreview(['YouTube', 'TikTok'], ''),
    'YouTube, TikTok'
  );
  assert.equal(
    formatFocusGuardTargetsPreview(['YouTube', 'TikTok', 'Instagram'], ''),
    'YouTube, TikTok, Instagram'
  );
  assert.equal(
    formatFocusGuardTargetsPreview(['YouTube', 'TikTok', 'Instagram'], 'reddit, x, youtube'),
    'YouTube, TikTok, Instagram +1'
  );
});

test('getNormalModeSettingsReset clears DND or disabled Windows notifications only when needed', () => {
  assert.deepEqual(
    getNormalModeSettingsReset({ doNotDisturb: true, windowsNotifications: true }),
    { doNotDisturb: false, windowsNotifications: true }
  );
  assert.deepEqual(
    getNormalModeSettingsReset({ doNotDisturb: false, windowsNotifications: false }),
    { doNotDisturb: false, windowsNotifications: true }
  );
  assert.deepEqual(
    getNormalModeSettingsReset({ doNotDisturb: true, windowsNotifications: false }),
    { doNotDisturb: false, windowsNotifications: true }
  );
  assert.deepEqual(
    getNormalModeSettingsReset({ focusGuardEnabled: true }),
    { doNotDisturb: false, windowsNotifications: true, focusGuardEnabled: false }
  );
  assert.deepEqual(
    getNormalModeSettingsReset({ doNotDisturb: true, focusGuardEnabled: true }),
    { doNotDisturb: false, windowsNotifications: true, focusGuardEnabled: false }
  );
  assert.equal(
    getNormalModeSettingsReset({
      doNotDisturb: false,
      windowsNotifications: true,
      focusGuardEnabled: false,
    }),
    null
  );
  assert.equal(
    getNormalModeSettingsReset({ doNotDisturb: false, windowsNotifications: true }),
    null
  );
  assert.equal(getNormalModeSettingsReset({}), null);
  assert.equal(getNormalModeSettingsReset(null), null);
});

test('countFocusGuardTargets deduplicates case-insensitively and ignores short custom entries', () => {
  assert.equal(countFocusGuardTargets([], ''), 0);
  assert.equal(countFocusGuardTargets(null, 'a,  , x'), 0);
  assert.equal(
    countFocusGuardTargets(['YouTube', 'TikTok'], 'youtube, reddit, x, tiktok, instagram'),
    4
  );
  assert.equal(
    countFocusGuardTargets(['Discord', 'discord', '  Slack  '], 'slack, twitter'),
    3
  );
});

test('getModeRuleSummary returns enabled and total rule counts for every mode', () => {
  assert.deepEqual(getModeRuleSummary('normal', DEFAULT_RULES_BY_MODE), {
    enabled: 0,
    total: 0,
  });
  assert.deepEqual(getModeRuleSummary('focus', DEFAULT_RULES_BY_MODE), {
    enabled: 2,
    total: 3,
  });
  assert.deepEqual(getModeRuleSummary('meeting', DEFAULT_RULES_BY_MODE), {
    enabled: 3,
    total: 3,
  });
  assert.deepEqual(getModeRuleSummary('game', DEFAULT_RULES_BY_MODE), {
    enabled: 3,
    total: 3,
  });

  const updated = toggleModeRule(
    { activeMode: 'focus', rulesByMode: DEFAULT_RULES_BY_MODE },
    'focus',
    'autoFocusTimer'
  );
  assert.deepEqual(getModeRuleSummary('focus', updated.rulesByMode), {
    enabled: 3,
    total: 3,
  });

  const allOff = {
    ...DEFAULT_RULES_BY_MODE,
    game: { muteNotifications: false, silenceBedo: false, hideIslandInGame: false },
  };
  assert.deepEqual(getModeRuleSummary('game', allOff), {
    enabled: 0,
    total: 3,
  });
});
