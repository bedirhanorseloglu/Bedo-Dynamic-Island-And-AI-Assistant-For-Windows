import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserPlaybackEnd } from '../electron/browser-playback-end.cjs';

const chrome = { hasSession: true, sourceApp: 'chrome.exe', title: 'Song', isPlaying: true };
const paused = { hasSession: true, sourceApp: 'Comet.ID', title: 'Video', isPlaying: false };

test('Chrome closes leaving a paused Comet session without resurrecting the old lyrics', () => {
  const check = createBrowserPlaybackEnd();
  for (const t of [0, 400, 800]) assert.equal(check(chrome, paused, 'status', t), 'retry');
  assert.equal(check(chrome, paused, 'status', 1200), 'clear');
  assert.equal(check({ hasSession: false }, paused, 'status', 15000), 'clear');
  assert.equal(check({}, { ...paused, isPlaying: true }, 'status', 15100), 'accept');
});

test('a brief paused tab during skip cannot end playback, a normal pause is accepted', () => {
  const check = createBrowserPlaybackEnd();
  assert.equal(check(chrome, paused, 'status', 0), 'retry');
  assert.equal(check(chrome, chrome, 'status', 400), 'accept');
  assert.equal(check(chrome, paused, 'status', 1500), 'retry');
  assert.equal(check(chrome, { ...chrome, isPlaying: false }, 'status', 1800), 'accept');
  assert.equal(check(chrome, paused, 'next', 2100), 'accept');
  assert.equal(check(chrome, { hasSession: false }, 'status', 2400), 'accept');
});

test('another paused tab of the same browser cannot keep lyrics running either', () => {
  const check = createBrowserPlaybackEnd();
  const other = { ...paused, sourceApp: chrome.sourceApp };
  assert.equal(check(chrome, other, 'status', 100), 'retry');
  assert.equal(check(chrome, other, 'status', 1300), 'clear');
});
