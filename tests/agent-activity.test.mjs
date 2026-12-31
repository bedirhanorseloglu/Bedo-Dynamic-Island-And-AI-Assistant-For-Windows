import test from 'node:test';
import assert from 'node:assert/strict';
import { directAgentTask, updateAgentActivity, AGENT_TIMEOUT_MS } from '../src/island/agentActivity.mjs';

for (const [provider, hook] of [['Claude', 'Claude Code'], ['Antigravity', 'Antigravity IDE'], ['Codex', 'Codex']]) {
  test(provider + ' separates direct requests from external sessions', () => {
    const event = directAgentTask(provider, '1');
    const external = send(new Map(), 'thinking', '1', 0, hook);
    const both = updateAgentActivity(external, { event, now: 1 });
    assert.equal(both.size, 2);
    const remaining = send(both, 'done', '1', 2, provider);
    assert.equal(remaining.size, 1);
    assert.equal(updateAgentActivity(remaining, { event: { ...event, type: 'done' }, now: 3 }).size, 0);
    assert.equal(updateAgentActivity(external, { now: AGENT_TIMEOUT_MS }).size, 0);
  });
}

test('Bedo keeps its own thinking indicator', () => {
  assert.equal(directAgentTask('Bedo', '1'), null);
});

function send(sessions, type, sessionId, now = 0, agent = 'Codex') {
  return updateAgentActivity(sessions, { event: { type, sessionId, agent }, now });
}

test('a terminal event clears activity even without a session ID', () => {
  for (const type of ['done', 'interrupted', 'error', 'cancelled']) {
    const busy = send(new Map(), 'thinking');
    assert.equal(send(busy, type).size, 0);
    assert.equal(busy.size, 1);
  }
});

test('each agent and session finishes independently', () => {
  let state = send(new Map(), 'thinking', 'a');
  state = send(state, 'working', 'b');
  state = send(state, 'approval', 'a', 1, 'Claude');
  state = send(state, 'done', 'a', 2, 'codex');
  assert.equal(state.size, 2);
  state = send(state, 'interrupted', 'b');
  assert.equal(state.size, 1);
  assert.equal(send(state, 'done', 'a', 3, 'Claude').size, 0);
});

test('only the refreshed session survives a missed stop event', () => {
  let state = send(new Map(), 'thinking', 'a');
  state = send(state, 'thinking', 'b');
  state = send(state, 'working', 'b', 100);
  assert.equal(state.size, 2);
  state = updateAgentActivity(state, { now: AGENT_TIMEOUT_MS });
  assert.equal(state.size, 1);
  assert.equal(send(state, 'done', 'b', AGENT_TIMEOUT_MS).size, 0);
  assert.equal(updateAgentActivity(state, { now: AGENT_TIMEOUT_MS + 100 }).size, 0);
});
