import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceScale } from '../src/bedo/voiceScale.mjs';

test('voice ribbon responds to quiet input and clamps invalid samples', () => {
  for (const value of [undefined, NaN, Infinity, -1, 0]) assert.equal(voiceScale(value), 0.55);
  assert.ok(voiceScale(0.1) > voiceScale(0));
  assert.equal(voiceScale(2), 1.5);
});

test('speech is independent of the mic and reduced motion takes priority', () => {
  assert.equal(voiceScale(0, true), voiceScale(1, true));
  assert.equal(voiceScale(0, true, true), voiceScale(1, false, true));
});

test('conversation bars settle in silence and clamp loud or invalid input', async () => {
  const { conversationLevel } = await import('../src/bedo/voiceScale.mjs');
  assert.equal(conversationLevel(.06,true),0);
  assert.equal(conversationLevel(NaN,true),0);
  assert.equal(conversationLevel(2,true),1);
  assert.equal(conversationLevel(0,false),conversationLevel(1,false));
});
