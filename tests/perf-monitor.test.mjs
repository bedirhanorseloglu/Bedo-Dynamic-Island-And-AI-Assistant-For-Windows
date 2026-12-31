import test from 'node:test';
import assert from 'node:assert/strict';
import { appendReading, SAMPLE_COUNT, trendFrames, trendPath } from '../src/performance/monitor.mjs';

test('does not animate missing, initial or stationary readings', () => {
  const path = trendPath([42]);
  assert.equal(trendFrames(null, path), null);
  assert.equal(trendFrames(path, null), null);
  assert.equal(trendFrames(path, trendPath([42])), null);
});

test('shifts existing peaks left and keeps the filled area aligned', () => {
  for (const count of [1, 8, SAMPLE_COUNT]) {
    const samples = Array(count).fill(0);
    samples[count - 1] = 100;
    const a = trendPath(samples);
    const b = trendPath([...samples, 0].slice(-SAMPLE_COUNT));
    const { line, area } = trendFrames(a, b);
    assert.ok(line[0].endsWith('105 3 C105 3 105 3 105 3'));
    assert.ok(line[1].endsWith('100 3 C102.5 3 102.5 25 105 25'));
    for (const [i, path] of [a, b].entries()) {
      assert.equal(line[i].match(/C/g).length, SAMPLE_COUNT);
      assert.equal(area[i], `${line[i]} V28 H${path.start} Z`);
    }
  }
});

test('skips the graph while waiting for metrics or after a failed request', () => {
  assert.equal(trendPath(undefined), null);
  assert.equal(trendPath(null), null);
  assert.equal(trendPath([]), null);
});

test('starts at the first measurement without inventing a rise from zero', () => {
  const { history } = appendReading(null, { ramPct: 85, cpuPct: 0 });
  assert.deepEqual(history.ram, [85]);
  assert.deepEqual(history.cpu, [0]);
  assert.deepEqual(history.igpu, []);
  assert.match(trendPath(history.ram).line, /^M105 /);
});

test('history rolls independently and resets on sleep or missing readings', () => {
  let reading;
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    reading = appendReading(reading, { cpuPct: i, dgpuActive: true, dgpuPct: 65 });
  }
  assert.equal(reading.history.cpu.length, SAMPLE_COUNT);
  assert.equal(reading.history.cpu[0], 1);
  const sleep = appendReading(reading, { dgpuSleeping: true, dgpuPct: 0, cpuPct: NaN });
  assert.deepEqual(sleep.history.dgpu, []);
  assert.deepEqual(sleep.history.cpu, []);
  const wake = appendReading(sleep, { dgpuActive: true, dgpuPct: 7 });
  assert.deepEqual(wake.history.dgpu, [7]);
});

test('bounds values and preserves matching SVG commands for animation', () => {
  const { history } = appendReading(null, { igpuPct: -2, ramPct: 102 });
  assert.equal(trendPath(history.igpu).end, 25);
  assert.equal(trendPath(history.ram).end, 3);
  for (const count of [1, 2, SAMPLE_COUNT]) {
    const path = trendPath(Array(count).fill(50));
    assert.equal(path.line.match(/C/g).length, SAMPLE_COUNT - 1);
    assert.ok(path.line.endsWith('105 14'));
  }
});
