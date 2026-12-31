import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationPreview } from '../src/settings/notificationPreview.mjs';

test('private previews contain neither sender nor message', () => {
  for (const lang of ['tr','en']) {
    const { message } = notificationPreview({ notifShowText: 'Hide' }, lang);
    assert.equal(message.title, message.app);
    assert.equal(message.subtitle, '');
    assert.ok(!JSON.stringify(message).includes('Deniz'));
    assert.ok(notificationPreview({}, lang).message.subtitle);
  }
});

test('preview respects either mute switch independently', () => {
  assert.equal(notificationPreview({}).muted, false);
  assert.equal(notificationPreview({ doNotDisturb: true }).muted, true);
  assert.equal(notificationPreview({ windowsNotifications: false }).muted, true);
});

test('preview respects the island minimum and the slider maximum', () => {
  for (const [notifDurationSec, expected] of [[2,3],[9,9],[16,15],['bad',5],[undefined,5]]) {
    assert.equal(notificationPreview({ notifDurationSec }).seconds, expected);
  }
});
