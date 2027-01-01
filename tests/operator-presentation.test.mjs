import test from 'node:test';
import assert from 'node:assert/strict';
import { livePresentation } from '../src/operator/livePresentation.mjs';

test('Approval takes precedence over typing and dictation', () => {
  const pendingApproval = { summary: 'Dosyayı sil', detail: 'C:/Belgeler/test.txt' };
  const view = livePresentation({ state: 'awaiting_approval', steeringOpen: true, pendingApproval }, 'tr', true);
  assert.equal(view.editing || view.listening || view.interactive, false);
  assert.equal(view.detail, pendingApproval.detail);
  assert.equal(view.title, pendingApproval.summary);
  assert.equal(view.height, 124);
});

test('A step is not a percentage, unknown and invalid steps stay hidden', () => {
  const state = { state: 'running', stepIndex: 2, goal: 'Open Paint', stepLabel: 'Opening Paint' };
  assert.equal(livePresentation(state, 'en').step, 'Step 2');
  assert.equal(livePresentation(state).step, 'Adım 2');
  assert.equal(livePresentation(state, 'en', true).title, 'Listening');
  for (const stepIndex of [0, -1, NaN, undefined]) assert.equal(livePresentation({ ...state, stepIndex }).step, '');
});

test('Terminal content replaces controls and avoids repeated completion copy', () => {
  const state = { state: 'completed', lastSummary: 'Görev tamamlandı.', goal: 'Not defterini aç', steeringOpen: true };
  assert.equal(livePresentation(state).detail, state.goal);
  for (const name of ['completed', 'error', 'stopped']) {
    const view = livePresentation({ ...state, state: name, pendingApproval: {} }, 'en', true);
    assert.equal(view.height, 64);
    assert.equal(view.approval || view.interactive || view.editing || view.listening, false);
  }
});
