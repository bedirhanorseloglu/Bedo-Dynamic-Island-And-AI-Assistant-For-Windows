import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserPlaybackEnd } from '../electron/browser-playback-end.cjs';

const chrome = { hasSession: true, sourceApp: 'chrome.exe', title: 'Song', isPlaying: true };
const paused = { hasSession: true, sourceApp: 'Comet.ID', title: 'Video', isPlaying: false };

test('alternating paused browsers cannot restart the timeout or repopulate karaoke', () => {
  const check = createBrowserPlaybackEnd();
  const edge = { ...paused, sourceApp: 'msedge.exe', title: 'Another video' };
  const firefox = { ...paused, sourceApp: 'firefox.exe' };
  assert.equal(check(chrome, edge, 'status', 100), 'retry');
  assert.equal(check(chrome, firefox, 'status', 900), 'retry');
  assert.equal(check(chrome, paused, 'status', 1300), 'clear');
  assert.equal(check({}, edge, 'status', 1500), 'clear');
  assert.equal(check({}, firefox, 'status', 1700), 'clear');
  assert.equal(check({}, { ...edge, isPlaying: true }, 'status', 1800), 'accept');
  assert.equal(check({}, firefox, 'playpause', 1900), 'accept');
});

test('an active second browser wins immediately and cancels the previous deadline', () => {
  const check = createBrowserPlaybackEnd();
  const firefox = { ...chrome, sourceApp: 'firefox.exe' };
  assert.equal(check(chrome, paused, 'status', 100), 'retry');
  assert.equal(check(chrome, firefox, 'status', 1000), 'accept');
  assert.equal(check(firefox, paused, 'status', 1500), 'retry');
  assert.equal(check(firefox, { ...firefox, isPlaying: false }, 'status', 1600), 'accept');
});

test('empty session followed by a paused browser stays empty until playback resumes', () => {
  const check = createBrowserPlaybackEnd();
  assert.equal(check(chrome, { hasSession: false }, 'status', 0), 'accept');
  assert.equal(check({}, paused, 'status', 200), 'clear');
  assert.equal(check({}, chrome, 'status', 300), 'accept');
});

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
