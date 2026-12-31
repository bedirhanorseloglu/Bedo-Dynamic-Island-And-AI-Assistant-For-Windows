import test from 'node:test';
import assert from 'node:assert/strict';
import { modeLean, restrictionActionKey } from '../src/modes/modePresentation.mjs';

test('Bedo stays still on mount, reselect, exit and unknown modes', () => {
  for (const [from, to] of [[null, 'focus'], ['game', 'game'], ['normal', null], ['focus', 'unknown']]) {
    assert.equal(modeLean(from, to), 0);
  }
});

test('Bedo leans toward the selected segment, with smaller gestures near center', () => {
  assert.equal(modeLean('focus', 'normal'), -3);
  assert.equal(modeLean('normal', 'focus'), -1);
  assert.equal(modeLean('game', 'meeting'), 1);
  assert.equal(modeLean('meeting', 'game'), 3);
});

test('Normal shows the scope of the settings reset', () => {
  assert.equal(restrictionActionKey(), null);
  assert.equal(restrictionActionKey(true), 'modes.clearDnd');
  assert.equal(restrictionActionKey(false, true), 'modes.clearMutedNotifs');
  assert.equal(restrictionActionKey(false, false, true), 'modes.clearFocusGuard');
  assert.equal(restrictionActionKey(false, true, true), 'modes.clearAll');
  assert.equal(restrictionActionKey(true, true, true), 'modes.clearAll');
});
