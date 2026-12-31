import test from 'node:test';
import assert from 'node:assert/strict';
import { activeGameProfile, gameOptions, gamePreviewMode, gameProfiles } from '../src/settings/gameProfiles.mjs';

test('default settings match balanced and each switch affects preset matching', () => {
  assert.equal(activeGameProfile(gameOptions({})), 'balanced');
  for (const [id, options] of Object.entries(gameProfiles)) {
    assert.equal(activeGameProfile(gameOptions(options)), id);
    for (const key of Object.keys(options)) {
      assert.equal(activeGameProfile({ ...options, [key]: !options[key] }), 'custom');
    }
  }
});

test('preview follows presets on desktop, in game and when brightness changes', () => {
  const modes = settings => ['desktop','game','brightness'].map(scene => gamePreviewMode(settings, scene));
  assert.deepEqual(modes(gameProfiles.light), ['idle','idle','hud']);
  assert.deepEqual(modes(gameProfiles.balanced), ['idle','hidden','hud']);
  assert.deepEqual(modes(gameProfiles.maxfps), ['idle','hidden','hidden']);
  assert.deepEqual(modes({ ...gameProfiles.maxfps, gameOptEnabled:false }), ['idle','idle','hud']);
});

test('full window hiding overrides idle visibility and still allows enabled indicators', () => {
  const settings = { gameOptHideIsland:false, gameOptDeepHideWindow:true };
  assert.equal(gamePreviewMode(settings, 'game'), 'hidden');
  assert.equal(gamePreviewMode(settings, 'brightness'), 'hud');
  assert.equal(gamePreviewMode({ ...gameProfiles.light, gameOptAllowHudAndNotifs:false }, 'brightness'), 'idle');
});
