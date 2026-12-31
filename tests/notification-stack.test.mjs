import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_STACK_ITEMS,
  STACK_CARD_GAP,
  STACK_CARD_HEIGHT,
  STACK_FOOTER_HEIGHT,
  MIN_CASCADE_STAY_MS,
  pushNotificationToStack,
  dismissNotificationFromStack,
  cycleNotificationStack,
  patchNotificationStackLogo,
  computeNotifStackLayout,
  advanceNotificationStackOnTimeout,
  shouldSuppressExpandedNotifCurtain,
} from '../src/notifications/notificationStackState.mjs';

test('pushNotificationToStack queues FIFO (first arrived stays in front), deduplicates in place, and caps length', () => {
  const n1 = { id: 'a', title: 'First', body: 'Hello', logo: 'data:img/a' };
  const n2 = { id: 'b', title: 'Second', body: 'World' };
  let stack = pushNotificationToStack([], n1);
  stack = pushNotificationToStack(stack, n2);
  assert.deepEqual(stack.map((i) => i.id), ['a', 'b']);

  // Duplicate id merges in place without displacing the front item
  stack = pushNotificationToStack(stack, { id: 'b', body: 'Updated' });
  assert.deepEqual(stack.map((i) => i.id), ['a', 'b']);
  assert.equal(stack[0].id, 'a');
  assert.equal(stack[1].title, 'Second');
  assert.equal(stack[1].body, 'Updated');

  // Existing front logo is preserved when duplicate updates body
  stack = pushNotificationToStack(stack, { id: 'a', body: 'Edited' });
  assert.deepEqual(stack.map((i) => i.id), ['a', 'b']);
  assert.equal(stack[0].logo, 'data:img/a');
  assert.equal(stack[0].body, 'Edited');

  // Caps to MAX_STACK_ITEMS keeping the earliest arrivals in front
  for (let i = 0; i < MAX_STACK_ITEMS + 3; i += 1) {
    stack = pushNotificationToStack(stack, { id: `x-${i}`, title: `Item ${i}` });
  }
  assert.equal(stack.length, MAX_STACK_ITEMS);
  assert.equal(stack[0].id, 'a');

  // Invalid notification is ignored
  assert.equal(pushNotificationToStack(stack, null).length, MAX_STACK_ITEMS);
});

test('dismissNotificationFromStack removes matching id cleanly and ignores unknown id', () => {
  const items = [{ id: '1' }, { id: '2' }, { id: '3' }];
  assert.deepEqual(dismissNotificationFromStack(items, '2').map((i) => i.id), ['1', '3']);
  assert.deepEqual(dismissNotificationFromStack(items, 'missing').map((i) => i.id), ['1', '2', '3']);
  assert.deepEqual(dismissNotificationFromStack(items, '').map((i) => i.id), ['1', '2', '3']);
});

test('cycleNotificationStack rotates forward/backward and no-ops on 0 or 1 item', () => {
  const empty = [];
  const single = [{ id: 'only' }];
  assert.equal(cycleNotificationStack(empty, 1), empty);
  assert.equal(cycleNotificationStack(single, 1), single);

  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(cycleNotificationStack(items, 1).map((i) => i.id), ['b', 'c', 'a']);
  assert.deepEqual(cycleNotificationStack(items, -1).map((i) => i.id), ['c', 'a', 'b']);
});

test('patchNotificationStackLogo fills missing logo without mutating existing logos', () => {
  const items = [
    { id: '1', logo: '' },
    { id: '2', logo: 'data:existing' },
    { id: '3', logo: '' },
  ];
  const patched = patchNotificationStackLogo(items, '1', 'data:new');
  assert.notEqual(patched, items);
  assert.equal(patched[0].logo, 'data:new');
  assert.equal(patched[1], items[1]);
  assert.equal(patched[2], items[2]);

  // Existing logo is preserved (same array reference returned)
  const unchanged = patchNotificationStackLogo(patched, '2', 'data:override');
  assert.equal(unchanged, patched);
  assert.equal(unchanged[1].logo, 'data:existing');
});

test('computeNotifStackLayout calculates single, collapsed peek, expanded fan-out, overflow, and floating offsets', () => {
  const singleAttached = computeNotifStackLayout({
    count: 1,
    primaryWidth: 380,
    primaryHeight: 60,
    isExpandedStack: false,
    islandStyle: 'Attached',
  });
  assert.equal(singleAttached.stackHeight, 0);
  assert.equal(singleAttached.totalHitHeight, 64);

  const collapsed2 = computeNotifStackLayout({
    count: 2,
    primaryWidth: 396,
    primaryHeight: 60,
    isExpandedStack: false,
    islandStyle: 'Attached',
  });
  assert.equal(collapsed2.visibleTrailingCount, 0);
  assert.equal(collapsed2.stackHeight, 0);
  assert.equal(collapsed2.totalHitHeight, 64);
  assert.equal(collapsed2.overflowCount, 0);

  const collapsed3Floating = computeNotifStackLayout({
    count: 3,
    primaryWidth: 396,
    primaryHeight: 60,
    isExpandedStack: false,
    islandStyle: 'Floating',
  });
  assert.equal(collapsed3Floating.stackHeight, 0);
  assert.equal(collapsed3Floating.totalHitHeight, 60 + 8 + 4);

  const expanded2 = computeNotifStackLayout({
    count: 2,
    primaryWidth: 396,
    primaryHeight: 60,
    isExpandedStack: true,
    islandStyle: 'Attached',
  });
  assert.equal(expanded2.stackHeight, 8 + STACK_CARD_HEIGHT);
  assert.equal(expanded2.totalHitHeight, 60 + 8 + STACK_CARD_HEIGHT + 8);

  const expanded5 = computeNotifStackLayout({
    count: 5,
    primaryWidth: 420,
    primaryHeight: 60,
    isExpandedStack: true,
    islandStyle: 'Floating',
  });
  const expectedStack = 8 + 2 * (STACK_CARD_HEIGHT + STACK_CARD_GAP) - STACK_CARD_GAP + (STACK_FOOTER_HEIGHT + 8);
  assert.equal(expanded5.overflowCount, 2);
  assert.equal(expanded5.stackHeight, expectedStack);
  assert.equal(expanded5.totalHitHeight, Math.min(350, 60 + expectedStack + 8 + 8));
  assert.ok(expanded5.totalHitHeight <= 350);
});

test('advanceNotificationStackOnTimeout pops only front card with smart pacing', () => {
  assert.deepEqual(advanceNotificationStackOnTimeout([], 5000), {
    nextItems: [],
    nextStayMs: 0,
    shouldClose: true,
  });

  assert.deepEqual(advanceNotificationStackOnTimeout([{ id: 'only' }], 5000), {
    nextItems: [],
    nextStayMs: 0,
    shouldClose: true,
  });

  const three = [{ id: 'n3' }, { id: 'n2' }, { id: 'n1' }];
  const step1 = advanceNotificationStackOnTimeout(three, 5000);
  assert.equal(step1.shouldClose, false);
  assert.equal(step1.nextStayMs, 3000);
  assert.deepEqual(step1.nextItems.map((i) => i.id), ['n2', 'n1']);

  // Respects MIN_CASCADE_STAY_MS floor for short durations
  const shortStep = advanceNotificationStackOnTimeout(three, 3000);
  assert.equal(shortStep.nextStayMs, MIN_CASCADE_STAY_MS);

  // Scales proportionally for longer durations
  const longStep = advanceNotificationStackOnTimeout(three, 8000);
  assert.equal(longStep.nextStayMs, 4800);
});

test('shouldSuppressExpandedNotifCurtain suppresses when any popover or history panel is open', () => {
  assert.equal(shouldSuppressExpandedNotifCurtain(), false);
  assert.equal(shouldSuppressExpandedNotifCurtain({}), false);
  assert.equal(shouldSuppressExpandedNotifCurtain({ notificationHistoryOpen: true }), true);
  assert.equal(shouldSuppressExpandedNotifCurtain({ showMenu: true }), true);
  assert.equal(shouldSuppressExpandedNotifCurtain({ showControlCenter: true }), true);
  assert.equal(shouldSuppressExpandedNotifCurtain({ showMusicServicePicker: true }), true);
});
