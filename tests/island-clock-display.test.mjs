import test from 'node:test';
import assert from 'node:assert/strict';
import { clockFormatPatch, formatIslandClock, uses24HourClock } from '../src/island/clockDisplay.mjs';

test('customizer changes survive a reload with an explicit format or automatic mode', () => {
  const evening = new Date(2026, 0, 1, 18, 30);
  for (const initial of ['24-hour · 18:30', '12-hour · 6:30 PM', 'Automatic', undefined]) {
    let settings = { clockFormat: initial };
    for (const next of [false, true, false]) {
      const patch = clockFormatPatch(settings.clockFormat, next);
      settings = JSON.parse(JSON.stringify({ ...settings, ...patch }));
      if (!initial || initial === 'Automatic') assert.equal(patch, null);
      const saved = settings.clockFormat;
      assert.equal(uses24HourClock(saved, next), next);
      assert.deepEqual(formatIslandClock(evening, saved, next),
        next ? { time: '18:30', suffix: '' } : { time: '06:30', suffix: 'PM' });
      assert.equal(clockFormatPatch(saved, next), null);
    }
  }
});

test('automatic format follows the saved clock preference', () => {
  const time = new Date(2026, 0, 1, 18, 3);
  assert.deepEqual(formatIslandClock(time, 'Automatic'), {time: '18:03', suffix: ''});
  assert.deepEqual(formatIslandClock(time, 'Automatic', false), {time: '06:03', suffix: 'PM'});
});

test('explicit formats override automatic mode at midnight and noon', () => {
  for (const hour of [0, 12]) {
    const date = new Date(2026, 0, 1, hour, 0);
    assert.deepEqual(formatIslandClock(date, '12-hour · 6:30 PM', true),
      {time: '12:00', suffix: hour ? 'PM' : 'AM'});
    assert.deepEqual(formatIslandClock(date, '24-hour · 18:30', false),
      {time: hour ? '12:00' : '00:00', suffix: ''});
  }
});
