import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOCUS_RING_RADIUS,
  FOCUS_RING_CIRCUMFERENCE,
  FOCUS_PILL_WIDTH_SOLO,
  DUAL_RESTING_WIDTH,
  DUAL_PEEK_MIN_WIDTH,
  DUAL_PEEK_MAX_WIDTH,
  DEFAULT_MEDIA_ACCENT,
  computeFocusRingProgress,
  splitCountdownSegments,
  resolveMediaAccent,
  shouldSuppressMediaPeek,
  computeDualPeekWidth,
  resolveDualBarWidth,
  toShellBodyWidth,
} from '../src/focus/focusCompactBar.mjs';

test('computeFocusRingProgress handles full, half, quarter, final-minute, completed, and edge inputs', () => {
  const full = computeFocusRingProgress({ timerSeconds: 25 * 60, focusMinutes: 25 });
  assert.equal(full.remainingRatio, 1);
  assert.equal(full.circumference, FOCUS_RING_CIRCUMFERENCE);
  assert.equal(full.strokeDashoffset, 0);
  assert.equal(full.phase, 'active');

  const half = computeFocusRingProgress({ timerSeconds: 12.5 * 60, focusMinutes: 25 });
  assert.equal(half.remainingRatio, 0.5);
  assert.ok(Math.abs(half.strokeDashoffset - FOCUS_RING_CIRCUMFERENCE * 0.5) < 0.01);

  assert.equal(computeFocusRingProgress({ timerSeconds: 300, focusMinutes: 25 }).phase, 'final-quarter');

  const finalMin = computeFocusRingProgress({ timerSeconds: 59, focusMinutes: 25 });
  assert.equal(finalMin.phase, 'final-minute');
  assert.equal(finalMin.isFinalMinute, true);

  const done = computeFocusRingProgress({ timerSeconds: 0, focusMinutes: 25 });
  assert.equal(done.strokeDashoffset, done.circumference);
  assert.equal(done.phase, 'completed');

  assert.equal(computeFocusRingProgress({ timerSeconds: 9999, focusMinutes: 10 }).remainingRatio, 1);

  const invalid = computeFocusRingProgress({ timerSeconds: -20, focusMinutes: NaN, radius: -5 });
  assert.equal(invalid.remainingRatio, 0);
  assert.equal(invalid.circumference, Number((2 * Math.PI * FOCUS_RING_RADIUS).toFixed(3)));
});

test('splitCountdownSegments marks leading dims and colon properly', () => {
  const normal = splitCountdownSegments('24:55');
  assert.deepEqual(normal.map((s) => s.char), ['2', '4', ':', '5', '5']);
  assert.deepEqual(normal.map((s) => s.isDim), [false, false, false, false, false]);
  assert.deepEqual(normal.map((s) => s.isColon), [false, false, true, false, false]);
  assert.deepEqual(splitCountdownSegments('05:12').map((s) => s.isDim), [true, false, false, false, false]);
  assert.deepEqual(splitCountdownSegments('00:42').map((s) => s.isDim), [true, true, true, false, false]);
  assert.deepEqual(splitCountdownSegments('').map((s) => s.char), ['0', '0', ':', '0', '0']);
});

test('resolveMediaAccent uses album color when enabled and falls back cleanly', () => {
  assert.deepEqual(
    resolveMediaAccent({ musicAccent: { rgb: '240, 120, 40', hex: '#f07828' } }),
    { rgb: '240, 120, 40', hex: '#f07828' },
  );
  assert.deepEqual(
    resolveMediaAccent({ musicAccent: { rgb: '240, 120, 40', hex: '#f07828' }, islandMusicColour: false }),
    DEFAULT_MEDIA_ACCENT,
  );
  assert.deepEqual(resolveMediaAccent({ musicAccent: {} }), DEFAULT_MEDIA_ACCENT);
  assert.deepEqual(
    resolveMediaAccent({ musicAccent: { rgb: '12, 34, 56' } }),
    { rgb: '12, 34, 56', hex: DEFAULT_MEDIA_ACCENT.hex },
  );
});

test('shouldSuppressMediaPeek suppresses peeks during the final minute and on completion', () => {
  assert.equal(shouldSuppressMediaPeek(25 * 60), false);
  assert.equal(shouldSuppressMediaPeek(60), false);
  assert.equal(shouldSuppressMediaPeek(59), true);
  assert.equal(shouldSuppressMediaPeek(0), true);
  assert.equal(shouldSuppressMediaPeek(NaN), true);
});

test('Unified Dual-Zone widths match solo, resting, and clamped peek budgets', () => {
  assert.equal(FOCUS_PILL_WIDTH_SOLO, 92);
  assert.equal(DUAL_RESTING_WIDTH, 118);
  assert.equal(resolveDualBarWidth({ peeking: false, title: 'A very long track title' }), DUAL_RESTING_WIDTH);
  assert.equal(computeDualPeekWidth(''), DUAL_PEEK_MIN_WIDTH);
  assert.equal(computeDualPeekWidth('A'.repeat(200)), DUAL_PEEK_MAX_WIDTH);
  const mid = computeDualPeekWidth('Blinding Lights');
  assert.ok(mid > DUAL_PEEK_MIN_WIDTH && mid < DUAL_PEEK_MAX_WIDTH);
  assert.equal(resolveDualBarWidth({ peeking: true, title: 'Blinding Lights' }), mid);
  assert.ok(computeDualPeekWidth('Short') <= computeDualPeekWidth('A much longer title'));
});

test('toShellBodyWidth subtracts both ears for Electron hit-testing', () => {
  assert.equal(toShellBodyWidth(118), 102);
  assert.equal(toShellBodyWidth(236), 220);
  assert.equal(toShellBodyWidth(undefined), DUAL_RESTING_WIDTH - 16);
});
