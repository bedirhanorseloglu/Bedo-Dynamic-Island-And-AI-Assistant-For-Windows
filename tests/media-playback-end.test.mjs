import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaPlaybackEnd } from '../electron/media-playback-end.cjs';

const chrome = { hasSession: true, sourceApp: 'chrome.exe', title: 'Song', isPlaying: true };
const paused = { hasSession: true, sourceApp: 'Comet.ID', title: 'Video', isPlaying: false };

test('alternating paused browsers cannot restart the timeout or repopulate karaoke', () => {
  const check = createMediaPlaybackEnd();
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
  const check = createMediaPlaybackEnd();
  const firefox = { ...chrome, sourceApp: 'firefox.exe' };
  assert.equal(check(chrome, paused, 'status', 100), 'retry');
  assert.equal(check(chrome, firefox, 'status', 1000), 'accept');
  assert.equal(check(firefox, paused, 'status', 1500), 'retry');
  assert.equal(check(firefox, { ...firefox, isPlaying: false }, 'status', 1600), 'accept');
});

test('empty session followed by a paused browser stays empty until playback resumes', () => {
  const check = createMediaPlaybackEnd();
  assert.equal(check(chrome, { hasSession: false }, 'status', 0), 'retry');
  assert.equal(check(chrome, { hasSession: false }, 'status', 1200), 'clear');
  assert.equal(check({}, paused, 'status', 1400), 'clear');
  assert.equal(check({}, chrome, 'status', 1500), 'accept');
});

test('Chrome closes leaving a paused Comet session without resurrecting the old lyrics', () => {
  const check = createMediaPlaybackEnd();
  for (const t of [0, 400, 800]) assert.equal(check(chrome, paused, 'status', t), 'retry');
  assert.equal(check(chrome, paused, 'status', 1200), 'clear');
  assert.equal(check({ hasSession: false }, paused, 'status', 15000), 'clear');
  assert.equal(check({}, { ...paused, isPlaying: true }, 'status', 15100), 'accept');
});

test('a brief paused tab during skip cannot end playback, a normal pause is accepted', () => {
  const check = createMediaPlaybackEnd();
  assert.equal(check(chrome, paused, 'status', 0), 'retry');
  assert.equal(check(chrome, chrome, 'status', 400), 'accept');
  assert.equal(check(chrome, paused, 'status', 1500), 'retry');
  assert.equal(check(chrome, { ...chrome, isPlaying: false }, 'status', 1800), 'accept');
  assert.equal(check(chrome, paused, 'next', 2100), 'accept');
  assert.equal(check(chrome, { hasSession: false }, 'status', 2400), 'retry');
  assert.equal(check(chrome, chrome, 'status', 2600), 'accept');
});

test('another paused tab of the same browser cannot keep lyrics running either', () => {
  const check = createMediaPlaybackEnd();
  const other = { ...paused, sourceApp: chrome.sourceApp };
  assert.equal(check(chrome, other, 'status', 100), 'retry');
  assert.equal(check(chrome, other, 'status', 1300), 'clear');
});

test('arbitrary sources share a single deadline across empty, paused and changing reads', () => {
  for (const sourceApp of ['Vendor.Reader!Player', 'unlisted.exe', 'app_crx_123', '', undefined]) {
    const check = createMediaPlaybackEnd();
    const active = { ...chrome, sourceApp, artist: 'One' };
    const background = { ...paused, sourceApp: 'Other.App!Music' };
    assert.equal(check(active, background, 'status', 100), 'retry');
    assert.equal(check(active, { hasSession: false }, 'status', 500), 'retry');
    assert.equal(check(active, { ...active, playbackStatus: 'Changing', isPlaying: false }, 'status', 900), 'retry');
    assert.equal(check(active, { ...background, sourceApp: 'Third.App' }, 'status', 1300), 'clear');
    assert.equal(check({}, background, 'status', 1500), 'clear');
    assert.equal(check({}, { ...background, isPlaying: true }, 'status', 1600), 'accept');
  }
});

test('same title across providers or artists is distinct, normal pauses remain visible', () => {
  const check = createMediaPlaybackEnd();
  const active = { ...chrome, sourceApp: 'Provider.A', artist: 'One' };
  const stopped = { ...active, isPlaying: false };
  assert.equal(check(active, { ...stopped, sourceApp: 'Provider.B' }, 'status', 20), 'retry');
  assert.equal(check(active, { ...stopped, artist: 'Two' }, 'status', 420), 'retry');
  assert.equal(check(active, stopped, 'status', 820), 'accept');
  assert.equal(check(active, { ...stopped, artist: '' }, 'status', 920), 'accept');
});
