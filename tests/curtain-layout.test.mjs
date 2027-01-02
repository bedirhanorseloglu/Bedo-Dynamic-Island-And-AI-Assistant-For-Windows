import test from 'node:test';
import assert from 'node:assert/strict';
import { curtainCardPose, curtainLayout } from '../src/notifications/curtainLayout.mjs';

test('a single notification remains anchored when hovered', () => {
  assert.deepEqual(curtainCardPose(0, false), curtainCardPose(0, true));
  assert.equal(curtainLayout(1, false).height, 50);
  assert.equal(curtainLayout(1, true).height, 50);
  assert.equal(curtainLayout(0, true).visible, 0);
});

test('closed stack leaves visible edges without displacing the front card', () => {
  const { height, visible } = curtainLayout(5, false);
  assert.equal(visible, 3);
  assert.equal(height, 72);
  let bottom = 0;
  for (let index = 0; index < visible; index++) {
    const pose = curtainCardPose(index, false);
    const edge = pose.y + 50 * pose.scale;
    assert.ok(edge > bottom && edge <= height);
    bottom = edge;
  }
});

test('opened cards have 6px gaps and reserve space for the history action', () => {
  for (const count of [2, 3, 4, 5]) {
    const { visible, overflow, height, footerY } = curtainLayout(count, true);
    assert.equal(visible + overflow, count);
    for (let i = 0; i < visible; i++) {
      const pose = curtainCardPose(i, true);
      assert.equal(pose.y, 56 * i);
      assert.equal(pose.scale, 1);
      assert.equal(pose.opacity, 1);
    }
    assert.equal(height, overflow ? footerY + 26 : footerY - 6);
    assert.ok(height <= 194);
  }
});
