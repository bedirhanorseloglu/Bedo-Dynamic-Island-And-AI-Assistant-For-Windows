import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { scheduleFirstExpansion } from '../src/performance/firstExpansion.mjs';
import discovery from '../electron/agent-discovery.cjs';

test('preparation waits for paint and idle, and cancels at every stage', () => {
  for (const steps of [0, 1, 2, 3]) {
    let next, prepared = 0;
    const schedule = cb => { next = cb; return 0; };
    const cancel = () => { next = null; };
    const stop = scheduleFirstExpansion({
      requestAnimationFrame: schedule, requestIdleCallback: schedule,
      cancelAnimationFrame: cancel, cancelIdleCallback: cancel,
    }, () => prepared++);
    for (let i = 0; i < steps; i++) next();
    stop();
    assert.equal(next, null);
    assert.equal(prepared, Number(steps === 3));
  }
});

test('overlapping discovery shares work, preserves custom IDE and refreshes after completion', async () => {
  const calls = [];
  const discover = discovery.createAgentDiscovery({
    home: 'home', env: { PATH: ['bin', 'bin'].join(path.delimiter) },
    access: async file => {
      calls.push(file);
      if (!['custom.exe', path.join('bin', 'codex.cmd')].includes(file)) throw Error('missing');
    },
  });
  const pending = discover('custom.exe');
  assert.equal(discover('custom.exe'), pending);
  assert.deepEqual(await pending, {
    detectedIde: 'custom.exe', antigravityInstalled: true, codexInstalled: true, claudeInstalled: false,
  });
  assert.equal(calls.filter(p => p === path.join('bin', 'claude.exe')).length, 1);
  assert.equal((await discover()).antigravityInstalled, false);
  await discover('custom.exe');
  assert.equal(calls.filter(p => p === 'custom.exe').length, 2);
});
