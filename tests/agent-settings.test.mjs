import test from 'node:test';
import assert from 'node:assert/strict';
import { providers, connectionState, recentJobs } from '../src/agents/settings.mjs';

test('distinguishes installed agents, connected agents and local history', () => {
  const state = { codexConnected: true, claudeInstalled: true };
  assert.deepEqual(providers.map(p => connectionState(p, state)), ['connected', 'missing', 'available', 'local']);
});

test('orders all providers by date across midnight without changing source jobs', () => {
  const history = {
    codexJobs: [{ timestamp: 1, time: '23:59' }, { timestamp: 2 }],
    claudeJobs: [{ timestamp: 5, time: '00:01' }],
    geminiJobs: [{ timestamp: 4 }],
    antigravityJobs: [{ timestamp: 3, agent: 'Antigravity IDE' }],
  };
  const jobs = recentJobs(history);
  assert.deepEqual(jobs.map(j => j.provider), ['claude', 'gemini', 'antigravity', 'codex']);
  assert.equal(jobs[2].agent, 'Antigravity IDE');
  assert.equal(history.claudeJobs[0].provider, undefined);
  assert.deepEqual(recentJobs({ claudeJobs: [null], codexJobs: {} }), []);
});
