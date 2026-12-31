import test from 'node:test';
import assert from 'node:assert/strict';
import { clockDisplay } from '../src/settings/clockDisplay.mjs';

const midnight = new Date(2027, 0, 1, 0, 3);
test('settings clock shows the new local day with padded time', () => {
  const clock = clockDisplay(midnight, 'tr-TR');
  assert.equal(clock.time, '00:03');
  assert.equal(clock.weekday, 'Cuma');
  assert.equal(clock.date, '1 Oca');
});
test('only active, named tracks replace the calendar', () => {
  const track = { hasSession: true, isPlaying: true, title: ' Song ', thumbnail: 'cover' };
  assert.equal(clockDisplay(midnight, 'en-US', track).title, 'Song');
  for (const change of [{isPlaying:false}, {hasSession:false}, {title:' '}]) {
    const clock = clockDisplay(midnight, 'en-US', {...track, ...change});
    assert.equal(clock.title, '');
    assert.equal(clock.cover, '');
  }
});
