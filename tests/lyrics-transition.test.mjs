import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LYRIC_LINE_TRANSITION_MS,
  createLyricsLineState,
  reduceLyricsLineState,
} from '../src/components/music-tab/lyricsTransitionState.mjs';

test('line-to-line advance increments lineSeq and preserves outgoing lyric lines', () => {
  assert.ok(LYRIC_LINE_TRANSITION_MS >= 300);

  let state = createLyricsLineState({
    trackKey: 'Song A__Artist A',
    lineKey: 'Song A__Artist A__0__First line',
    primaryLine: 'First line',
    secondaryLine: 'Second line',
  });

  state = reduceLyricsLineState(state, {
    type: 'SYNC_LINE',
    trackKey: 'Song A__Artist A',
    lineKey: 'Song A__Artist A__1__Second line',
    primaryLine: 'Second line',
    secondaryLine: 'Third line',
    suppressAnimation: false,
  });

  assert.equal(state.isTransitioning, true);
  assert.equal(state.lineSeq, 1);
  assert.equal(state.outgoingPrimary, 'First line');
  assert.equal(state.outgoingSecondary, 'Second line');
  assert.equal(state.currentPrimary, 'Second line');
  assert.equal(state.currentSecondary, 'Third line');
});

test('LINE_TRANSITION_COMPLETE clears only for matching lineSeq', () => {
  let state = createLyricsLineState({
    trackKey: 'Song A__Artist A',
    lineKey: '0',
    primaryLine: 'Line 1',
    secondaryLine: 'Line 2',
  });

  state = reduceLyricsLineState(state, {
    type: 'SYNC_LINE',
    trackKey: 'Song A__Artist A',
    lineKey: '1',
    primaryLine: 'Line 2',
    secondaryLine: 'Line 3',
    suppressAnimation: false,
  });

  const stale = reduceLyricsLineState(state, {
    type: 'LINE_TRANSITION_COMPLETE',
    lineSeq: 999,
  });
  assert.equal(stale.isTransitioning, true);
  assert.equal(stale.outgoingPrimary, 'Line 1');

  const done = reduceLyricsLineState(state, {
    type: 'LINE_TRANSITION_COMPLETE',
    lineSeq: state.lineSeq,
  });
  assert.equal(done.isTransitioning, false);
  assert.equal(done.outgoingPrimary, '');
  assert.equal(done.outgoingSecondary, '');
});

test('suppressAnimation or track change updates immediately without vertical lyric transition', () => {
  let state = createLyricsLineState({
    trackKey: 'Song A__Artist A',
    lineKey: '0',
    primaryLine: 'Old track line',
    secondaryLine: 'Old next line',
  });

  const suppressed = reduceLyricsLineState(state, {
    type: 'SYNC_LINE',
    trackKey: 'Song A__Artist A',
    lineKey: '1',
    primaryLine: 'New line during skip',
    secondaryLine: 'Next line during skip',
    suppressAnimation: true,
  });
  assert.equal(suppressed.isTransitioning, false);
  assert.equal(suppressed.lineSeq, 0);
  assert.equal(suppressed.outgoingPrimary, '');
  assert.equal(suppressed.currentPrimary, 'New line during skip');

  const switchedTrack = reduceLyricsLineState(suppressed, {
    type: 'SYNC_LINE',
    trackKey: 'Song B__Artist B',
    lineKey: '0',
    primaryLine: 'Track B line 1',
    secondaryLine: 'Track B line 2',
    suppressAnimation: false,
  });
  assert.equal(switchedTrack.isTransitioning, false);
  assert.equal(switchedTrack.lineSeq, 0);
  assert.equal(switchedTrack.currentPrimary, 'Track B line 1');
});

test('duplicate same-line sync is a referential no-op', () => {
  const state = createLyricsLineState({
    trackKey: 'Song A__Artist A',
    lineKey: '0',
    primaryLine: 'Same line',
    secondaryLine: 'Same next',
  });
  const next = reduceLyricsLineState(state, {
    type: 'SYNC_LINE',
    trackKey: 'Song A__Artist A',
    lineKey: '0',
    primaryLine: 'Same line',
    secondaryLine: 'Same next',
    suppressAnimation: false,
  });
  assert.equal(next, state);
});
