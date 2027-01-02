import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOCK_LAYOUT_METRICS,
  MAX_DOCK_SHORTCUTS,
  clampDockShortcuts,
  computeDockPillAvailableWidth,
  computeDockPillWidth,
  computeDockTabsWorstCaseWidth,
  dockSlotWidth,
  computeMaxDockShortcuts,
  resolveDockShortcutsLayout,
} from '../src/dock/dockShortcutsPolicy.mjs';

const makeApps = (count) => Array.from({ length: count }, (_, i) => ({ id: `app_${i}`, name: `App ${i}` }));

test('extra dock spacing respects every capacity boundary and stays stable at the limit', () => {
  for (let width = 36; width <= 260; width++) {
    const capacity = computeMaxDockShortcuts({ availableWidth: width });
    for (let count = 0; count <= capacity; count++) {
      const { visibleShortcuts, showAddButton } = resolveDockShortcutsLayout({ shortcuts: makeApps(count), availableWidth: width });
      const buttons = visibleShortcuts.length + Number(showAddButton);
      const slot = dockSlotWidth(width, buttons);
      assert.ok(slot >= 22 && slot <= 26);
      assert.ok(buttons * slot + DOCK_LAYOUT_METRICS.pillChromeWidth <= width);
    }
  }
  assert.equal(dockSlotWidth(205, 7), 26);
  assert.equal(dockSlotWidth(205, 8), 23);
  assert.equal(dockSlotWidth(205, 0), 22);
});

test('computeDockTabsWorstCaseWidth matches standard 9-tab dock geometry and handles edge cases', () => {
  assert.equal(computeDockTabsWorstCaseWidth(), 364);
  assert.equal(computeDockTabsWorstCaseWidth({ navTabCount: 0 }), 0);
  assert.equal(computeDockTabsWorstCaseWidth({ navTabCount: -3 }), 0);
  assert.equal(
    computeDockTabsWorstCaseWidth({ navTabCount: 1 }),
    DOCK_LAYOUT_METRICS.navTabActiveMaxWidth + DOCK_LAYOUT_METRICS.navTabsSafetyMargin
  );
});

test('MAX_DOCK_SHORTCUTS equals 8 for the standard 584px dock inner width with divider', () => {
  assert.equal(computeDockPillAvailableWidth(), 205);
  assert.equal(MAX_DOCK_SHORTCUTS, 8);
});

test('replacing the add control with the final shortcut keeps the rail stationary', () => {
  const full = computeDockPillWidth(8);
  assert.equal(full, 190);
  assert.equal(computeDockPillWidth(7, { includePlus: true }), full);
  assert.equal(computeMaxDockShortcuts({ availableWidth: full - 1 }), 7);
  assert.equal(computeMaxDockShortcuts({ availableWidth: full }), 8);
});

test('dock width invariants guarantee zero overflow and maximal packing', () => {
  const reservedTabs = computeDockTabsWorstCaseWidth();
  const maxWidthFull =
    computeDockPillWidth(MAX_DOCK_SHORTCUTS, { includePlus: false }) +
    DOCK_LAYOUT_METRICS.dockGap +
    reservedTabs;
  const maxWidthWithPlus =
    computeDockPillWidth(MAX_DOCK_SHORTCUTS - 1, { includePlus: true }) +
    DOCK_LAYOUT_METRICS.dockGap +
    reservedTabs;
  const overflowWidth =
    computeDockPillWidth(MAX_DOCK_SHORTCUTS + 1, { includePlus: false }) +
    DOCK_LAYOUT_METRICS.dockGap +
    reservedTabs;

  assert.ok(maxWidthFull <= DOCK_LAYOUT_METRICS.dockInnerWidth);
  assert.ok(maxWidthWithPlus <= DOCK_LAYOUT_METRICS.dockInnerWidth);
  assert.ok(overflowWidth > DOCK_LAYOUT_METRICS.dockInnerWidth);
});

test('resolveDockShortcutsLayout toggles add button and slices overflow properly', () => {
  const empty = resolveDockShortcutsLayout({ shortcuts: [] });
  assert.equal(empty.maxCapacity, MAX_DOCK_SHORTCUTS);
  assert.equal(empty.isFull, false);
  assert.equal(empty.showAddButton, true);
  assert.equal(empty.hiddenCount, 0);
  assert.equal(empty.remainingSlots, MAX_DOCK_SHORTCUTS);

  const seven = resolveDockShortcutsLayout({ shortcuts: makeApps(7) });
  assert.equal(seven.visibleShortcuts.length, 7);
  assert.equal(seven.isFull, false);
  assert.equal(seven.showAddButton, true);
  assert.equal(seven.remainingSlots, 1);

  const eight = resolveDockShortcutsLayout({ shortcuts: makeApps(8) });
  assert.equal(eight.visibleShortcuts.length, 8);
  assert.equal(eight.isFull, true);
  assert.equal(eight.showAddButton, false);
  assert.equal(eight.hiddenCount, 0);
  assert.equal(eight.remainingSlots, 0);

  const twelve = resolveDockShortcutsLayout({ shortcuts: makeApps(12) });
  assert.equal(twelve.visibleShortcuts.length, 8);
  assert.equal(twelve.hiddenCount, 4);
  assert.equal(twelve.isFull, true);
  assert.equal(twelve.showAddButton, false);
  assert.equal(twelve.remainingSlots, 0);
});

test('resolveDockShortcutsLayout adapts dynamically to availableWidth', () => {
  const narrow = resolveDockShortcutsLayout({ shortcuts: makeApps(10), availableWidth: 120 });
  const wide = resolveDockShortcutsLayout({ shortcuts: makeApps(10), availableWidth: 260 });

  assert.equal(narrow.maxCapacity, computeMaxDockShortcuts({ availableWidth: 120 }));
  assert.ok(narrow.maxCapacity < MAX_DOCK_SHORTCUTS);
  assert.equal(narrow.visibleShortcuts.length, narrow.maxCapacity);
  assert.equal(narrow.isFull, true);
  assert.equal(narrow.showAddButton, false);

  assert.ok(wide.maxCapacity > MAX_DOCK_SHORTCUTS);
  assert.equal(wide.visibleShortcuts.length, 10);
  assert.equal(wide.isFull, false);
  assert.equal(wide.showAddButton, true);
});

test('clampDockShortcuts clamps to maxCapacity and handles invalid inputs', () => {
  assert.deepEqual(clampDockShortcuts(null), []);
  assert.deepEqual(clampDockShortcuts(undefined), []);
  assert.equal(clampDockShortcuts(makeApps(15)).length, MAX_DOCK_SHORTCUTS);
  assert.equal(clampDockShortcuts(makeApps(5), 3).length, 3);
  assert.equal(clampDockShortcuts(makeApps(2), 9).length, 2);
});
