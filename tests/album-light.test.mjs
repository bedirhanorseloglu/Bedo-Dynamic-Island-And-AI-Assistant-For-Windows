import test from 'node:test';
import assert from 'node:assert/strict';
import { albumPalette, albumLightStrength, lightBudget, lightColors } from '../src/media/albumLight.mjs';
import { createAlbumMeter } from '../electron/album-meter.cjs';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { execFileSync } from 'node:child_process';

test('only visible playback with explicit opt-in starts the meter', () => {
  const active = { playing: true, visible: true, mode: 'expanded' };
  assert.deepEqual(lightBudget(active), { fps: 30, listen: false });
  assert.deepEqual(lightBudget({ ...active, rhythm: true, mode: 'music-bar' }), { fps: 20, listen: true });
  for (const change of [{ visible: false }, { playing: false }, { saver: true }, { reduced: true }, { mode: 'idle' }]) {
    assert.deepEqual(lightBudget({ ...active, rhythm: true, ...change }), { fps: 0, listen: false });
  }
  for (const colors of [sample(), sample([210, 90, 20, 255])]) {
    const buffer = lightColors(colors);
    assert.equal(buffer.length, 9);
    assert.ok(buffer.every(n => n >= 0 && n <= 1));
  }
});

test('meter forwards bounded levels once and stops on opt out', async () => {
  const levels = [];
  let starts = 0, stops = 0;
  const stdout = new PassThrough();
  const set = createAlbumMeter({ send: values => levels.push(values), launch() {
    starts++;
    return Object.assign(new EventEmitter(), { stdout, kill() { stops++; } });
  } });
  set(true);
  set(true);
  await new Promise(resolve => setTimeout(resolve, 240));
  stdout.write('0,255,17\n-1,22,1\n300,1,1\n');
  set(false);
  stdout.end('0,0,0\n');
  assert.deepEqual(levels, [[0, 255, 17]]);
  assert.equal(starts, 1);
  assert.equal(stops, 1);
});

test('native filters isolate silence, bass, mids and treble', { skip: process.platform !== 'win32' }, () => {
  const rows = execFileSync('electron/album-meter.exe', ['--test'], { windowsHide: true, encoding: 'utf8' })
    .trim().split(/\r?\n/).map(row => row.split(',').map(Number));
  assert.deepEqual(rows.shift(), [0, 0, 0]);
  assert.deepEqual(rows.map(row => row.indexOf(Math.max(...row))), [0, 1, 2]);
});

const sample = (...colors) => albumPalette(new Uint8ClampedArray(colors.flat()));

test('retains separate artwork hues and disregards transparent pixels and bars', () => {
  const red = [240, 20, 20, 255];
  assert.deepEqual(sample(red, red, [0, 0, 0, 255], [255, 0, 255, 0],
    [10, 200, 220, 255], [220, 160, 50, 255]),
  ['rgb(240 20 20)', 'rgb(10 200 220)', 'rgb(220 160 50)']);
});

test('monochrome, dark and missing artwork yield three bounded colors', () => {
  assert.deepEqual(sample([180, 180, 180, 255]), sample());
  assert.equal(sample().length, 3);
  assert.deepEqual(sample([60, 10, 20, 255]), ['rgb(168 28 56)', 'rgb(124 21 41)', 'rgb(198 107 125)']);
});

test('all shell modes retain light, with quieter reading, status and paused states', () => {
  for (const mode of ['expanded', 'music-bar', 'focus-bar-media', 'mini-progress', 'idle', 'hud', 'notif-toast', 'battery']) {
    const strength = albumLightStrength(mode, 'home', true);
    assert.ok(strength > 0 && strength <= 1);
    assert.ok(albumLightStrength(mode, 'home', false) < strength);
  }
  for (const tab of ['robo', 'notes', 'cal', 'home', 'timer', 'inbox']) {
    assert.ok(albumLightStrength('expanded', tab, true) < albumLightStrength('expanded', 'music', true));
  }
});
