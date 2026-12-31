import test from 'node:test';
import assert from 'node:assert/strict';
import { guardTerms, uniqueTargets, toggleGuardTarget } from '../src/focus/guardTargets.mjs';

test('keywords follow the two-character guard rule and ignore repeated names', () => {
  assert.deepEqual(guardTerms(' Roblox, ,x,roBlox, Twitch ,'), ['Roblox', 'Twitch']);
  assert.deepEqual(guardTerms(null), []);
});

test('the X preset stays available and duplicate apps count once', () => {
  assert.deepEqual(uniqueTargets(['X', 'Discord', 'discord ', undefined]), ['X','Discord']);
});

test('toggling a target keeps the previous selection immutable', () => {
  const names = ['TikTok', 'Discord'];
  assert.deepEqual(toggleGuardTarget(names, 'discord'), ['TikTok']);
  assert.deepEqual(toggleGuardTarget(names, 'X'), ['TikTok','Discord','X']);
  assert.deepEqual(names, ['TikTok','Discord']);
});
