import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationDelivery } from '../electron/notification-delivery.cjs';
import {
  pushNotificationToStack, dismissNotificationFromStack, advanceNotificationStackOnTimeout,
} from '../src/notifications/notificationStackState.mjs';

test('a later lookup completing first cannot overtake the first alert', async () => {
  const timers = [];
  let stack = [];
  const enqueue = createNotificationDelivery({
    needsRetry: event => event.id !== 'B',
    schedule: callback => timers.push(callback),
    lookup: ({ id }) => ({ matchedByExactId: true, id }),
    deliver: (event, meta) => { stack = pushNotificationToStack(stack, { ...event, meta }); },
    onError: assert.fail,
  });
  enqueue({ id: 'A' }, {});
  enqueue({ id: 'B' }, {});
  const done = enqueue({ id: 'C' }, {});
  timers[1]();
  await Promise.resolve();
  assert.equal(stack.length, 0);
  timers[0]();
  await done;
  assert.deepEqual(stack.map(item => item.id), ['A', 'B', 'C']);
  assert.equal(stack[0].meta.id, 'A');
  assert.equal(advanceNotificationStackOnTimeout(stack).nextItems[0].id, 'B');
  assert.deepEqual(dismissNotificationFromStack(stack, 'B').map(item => item.id), ['A', 'C']);
});

test('failed retry falls back and a failed delivery does not stall subsequent alerts', async () => {
  const delivered = [];
  const errors = [];
  const enqueue = createNotificationDelivery({
    needsRetry: () => true,
    schedule: callback => callback(),
    lookup: () => { throw new Error('offline'); },
    deliver: (event, meta) => {
      if (event.id === 'B') throw new Error('delivery');
      delivered.push(meta.label);
    },
    onError: error => errors.push(error.message),
  });
  for (const id of ['A', 'B', 'C']) await enqueue({ id }, { label: id });
  assert.deepEqual(delivered, ['A', 'C']);
  assert.deepEqual(errors, ['delivery']);
});
