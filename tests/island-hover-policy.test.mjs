import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateHoverCollapse,
  isBedoTurnBusy,
  shouldAutoPauseBedo,
  TURN_ACTIVITY_GRACE_MS,
} from '../src/components/island-hover/hoverCollapsePolicy.mjs';

test('isBedoTurnBusy stays true while loading, streaming, thinking, or speaking', () => {
  assert.equal(isBedoTurnBusy({ roboLoading: true, paused: true }), true);
  assert.equal(isBedoTurnBusy({ roboStreaming: true, paused: true }), true);
  assert.equal(isBedoTurnBusy({ paused: false, jarvisState: 'THINKING' }), true);
  assert.equal(isBedoTurnBusy({ paused: false, jarvisState: 'SPEAKING' }), true);

  assert.equal(isBedoTurnBusy({ paused: false, jarvisState: 'LISTENING' }), false);
  assert.equal(isBedoTurnBusy({ paused: true, jarvisState: 'THINKING' }), false);
});

test('evaluateHoverCollapse collapses normally when cursor leaves unless suppressed or pending approval', () => {
  assert.equal(
    evaluateHoverCollapse({ isHovered: false, pendingApproval: false, suppressUntilMs: 0, nowMs: 5000 }).action,
    'collapse'
  );
  assert.equal(
    evaluateHoverCollapse({ isHovered: true, pendingApproval: false, suppressUntilMs: 0, nowMs: 5000 }).action,
    'keep-open'
  );
  assert.equal(
    evaluateHoverCollapse({ isHovered: false, pendingApproval: true, suppressUntilMs: 0, nowMs: 5000 }).action,
    'keep-open'
  );
  const deferred = evaluateHoverCollapse({
    isHovered: false,
    pendingApproval: false,
    suppressUntilMs: 7000,
    nowMs: 5000,
  });
  assert.equal(deferred.action, 'defer');
  assert.equal(deferred.deferMs, 2030);
});

test('shouldAutoPauseBedo never pauses Bedo while answering or during tool-to-speech handoff grace', () => {
  assert.equal(
    shouldAutoPauseBedo({
      islandMode: 'idle',
      activeTab: 'robo',
      bedoRunning: true,
      bedoPaused: false,
      busy: true,
      lastWakeAtMs: 0,
      lastTurnActivityMs: 0,
      nowMs: 10000,
    }),
    false
  );

  // Brief gap between tool_response (LISTENING) and Gemini Live SPEAKING
  assert.equal(
    shouldAutoPauseBedo({
      islandMode: 'idle',
      activeTab: 'robo',
      bedoRunning: true,
      bedoPaused: false,
      busy: false,
      lastWakeAtMs: 0,
      lastTurnActivityMs: 8000,
      nowMs: 10000,
    }),
    false
  );

  // Once grace period passes and Bedo is idle, auto-pause is allowed
  assert.equal(
    shouldAutoPauseBedo({
      islandMode: 'idle',
      activeTab: 'robo',
      bedoRunning: true,
      bedoPaused: false,
      busy: false,
      lastWakeAtMs: 0,
      lastTurnActivityMs: 1000,
      nowMs: 1000 + TURN_ACTIVITY_GRACE_MS + 100,
    }),
    true
  );

  // Transient Contextual Peek overlay never auto-pauses Bedo Live
  assert.equal(
    shouldAutoPauseBedo({
      islandMode: 'peek',
      activeTab: 'timer',
      bedoRunning: true,
      bedoPaused: false,
      busy: false,
      lastWakeAtMs: 0,
      lastTurnActivityMs: 1000,
      nowMs: 1000 + TURN_ACTIVITY_GRACE_MS + 100,
    }),
    false
  );
});
