import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  evaluateIslandPointerState,
} = require('../electron/island-pointer-policy.cjs');

const CANVAS_WIDTH = 780;
const IDLE_SHAPE = { bodyWidth: 136, height: 22, earRadius: 8, droplet: 0 };
const MUSIC_SHAPE = { bodyWidth: 350, height: 26, earRadius: 9, droplet: 0 };
const EXPANDED_SHAPE = { bodyWidth: 620, height: 286, earRadius: 0, droplet: 0 };
const NOTIF_SHAPE = { bodyWidth: 396, height: 60, earRadius: 0, droplet: 0 };
const FOCUS_MEDIA_SHAPE = { bodyWidth: 104, height: 26, earRadius: 8, droplet: 1 };

const CENTER_X = CANVAS_WIDTH / 2; // 390

test('On hover + collapsed idle: hovering browser tab strip yields and passes clicks through', () => {
  for (const relY of [4, 14, 22, 30, 38]) {
    const res = evaluateIslandPointerState({
      relX: CENTER_X,
      relY,
      canvasWidth: CANVAS_WIDTH,
      shape: IDLE_SHAPE,
      modeKey: 'idle',
      openMode: 'On hover',
      isHoveringNotch: false,
    });
    assert.equal(res.shouldYield, true, `expected yield at relY=${relY}`);
    assert.equal(res.shouldIgnoreMouse, true, `expected click-through at relY=${relY}`);
    assert.equal(res.shouldExpand, false, `expected no expand at relY=${relY}`);
  }
});

test('On hover + collapsed idle: pushing to physical top ceiling (y <= 3) expands immediately', () => {
  for (const relY of [0, 1, 2, 3]) {
    const res = evaluateIslandPointerState({
      relX: CENTER_X,
      relY,
      canvasWidth: CANVAS_WIDTH,
      shape: IDLE_SHAPE,
      modeKey: 'idle',
      openMode: 'On hover',
      isHoveringNotch: false,
    });
    assert.equal(res.shouldExpand, true, `expected expand at relY=${relY}`);
    assert.equal(res.shouldIgnoreMouse, false, `expected mouse capture at relY=${relY}`);
    assert.equal(res.shouldYield, false, `expected no yield at relY=${relY}`);
  }
});

test('On hover + collapsed idle: handoff guard prevents flicker when moving down right after ceiling trigger', () => {
  const res = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 18,
    canvasWidth: CANVAS_WIDTH,
    shape: IDLE_SHAPE,
    modeKey: 'idle',
    openMode: 'On hover',
    isHoveringNotch: true,
  });
  assert.equal(res.shouldExpand, true);
  assert.equal(res.shouldIgnoreMouse, false);
  assert.equal(res.shouldYield, false);
});

test('On hover + music-bar: yields in tab band and ignores outside X bounds', () => {
  const yielding = evaluateIslandPointerState({
    relX: CENTER_X + 120,
    relY: 16,
    canvasWidth: CANVAS_WIDTH,
    shape: MUSIC_SHAPE,
    modeKey: 'music-bar',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(yielding.shouldYield, true);
  assert.equal(yielding.shouldIgnoreMouse, true);
  assert.equal(yielding.shouldExpand, false);

  const outsideX = evaluateIslandPointerState({
    relX: 20,
    relY: 16,
    canvasWidth: CANVAS_WIDTH,
    shape: MUSIC_SHAPE,
    modeKey: 'music-bar',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(outsideX.shouldYield, false);
  assert.equal(outsideX.shouldIgnoreMouse, true);
  assert.equal(outsideX.shouldExpand, false);
});

test('Expanded and interactive overlays never yield and capture mouse normally', () => {
  const expanded = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 150,
    canvasWidth: CANVAS_WIDTH,
    shape: EXPANDED_SHAPE,
    modeKey: 'expanded',
    openMode: 'On hover',
    isHoveringNotch: true,
  });
  assert.equal(expanded.shouldIgnoreMouse, false);
  assert.equal(expanded.shouldExpand, true);
  assert.equal(expanded.shouldYield, false);

  const notif = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 30,
    canvasWidth: CANVAS_WIDTH,
    shape: NOTIF_SHAPE,
    modeKey: 'notif-toast',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(notif.shouldIgnoreMouse, false);
  assert.equal(notif.shouldYield, false);
});

test('On click mode: preserves direct click inside visual height but removes invisible 14px bottom dead-zone', () => {
  const insideVisual = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 14,
    canvasWidth: CANVAS_WIDTH,
    shape: IDLE_SHAPE,
    modeKey: 'idle',
    openMode: 'On click',
    isHoveringNotch: false,
  });
  assert.equal(insideVisual.shouldIgnoreMouse, false);
  assert.equal(insideVisual.shouldExpand, false);
  assert.equal(insideVisual.shouldYield, false);

  const belowVisual = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 26,
    canvasWidth: CANVAS_WIDTH,
    shape: IDLE_SHAPE,
    modeKey: 'idle',
    openMode: 'On click',
    isHoveringNotch: false,
  });
  assert.equal(belowVisual.shouldIgnoreMouse, true);
  assert.equal(belowVisual.shouldYield, false);
});

test('On hover + focus-bar-media: hovering over the detached media droplet yields and passes clicks through', () => {
  // Detached media droplet sits at left: calc(50% + 68px) -> 458..506px in 780px canvas.
  for (const relX of [460, 482, 504]) {
    const yielding = evaluateIslandPointerState({
      relX,
      relY: 16,
      canvasWidth: CANVAS_WIDTH,
      shape: FOCUS_MEDIA_SHAPE,
      modeKey: 'focus-bar-media',
      openMode: 'On hover',
      isHoveringNotch: false,
    });
    assert.equal(yielding.shouldYield, true, `expected yield over droplet at relX=${relX}`);
    assert.equal(yielding.shouldIgnoreMouse, true, `expected click-through over droplet at relX=${relX}`);
    assert.equal(yielding.shouldExpand, false, `expected no expand over droplet at relX=${relX}`);
  }

  const ceiling = evaluateIslandPointerState({
    relX: 482,
    relY: 1,
    canvasWidth: CANVAS_WIDTH,
    shape: FOCUS_MEDIA_SHAPE,
    modeKey: 'focus-bar-media',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(ceiling.shouldExpand, true);
  assert.equal(ceiling.shouldYield, false);
  assert.equal(ceiling.shouldIgnoreMouse, false);
});

test('Contextual Peek mode captures mouse inside bounds without expanding or yielding', () => {
  const peekShape = { bodyWidth: 420, height: 68, earRadius: 0, droplet: 0 };
  const inside = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 40,
    canvasWidth: CANVAS_WIDTH,
    shape: peekShape,
    modeKey: 'peek',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(inside.shouldIgnoreMouse, false);
  assert.equal(inside.shouldExpand, false);
  assert.equal(inside.shouldYield, false);

  const outside = evaluateIslandPointerState({
    relX: 20,
    relY: 40,
    canvasWidth: CANVAS_WIDTH,
    shape: peekShape,
    modeKey: 'peek',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(outside.shouldIgnoreMouse, true);
  assert.equal(outside.shouldExpand, false);
  assert.equal(outside.shouldYield, false);
});

test('Stacked notif-toast captures pointer across fanned dynamic height and ignores below height + 6', () => {
  const stackedShape = { bodyWidth: 396, height: 205, earRadius: 0, droplet: 0 };
  for (const relY of [30, 120, 205]) {
    const inside = evaluateIslandPointerState({
      relX: CENTER_X,
      relY,
      canvasWidth: CANVAS_WIDTH,
      shape: stackedShape,
      modeKey: 'notif-toast',
      openMode: 'On hover',
      isHoveringNotch: false,
    });
    assert.equal(inside.shouldIgnoreMouse, false, `expected capture at relY=${relY}`);
    assert.equal(inside.shouldYield, false, `expected no yield at relY=${relY}`);
  }

  const below = evaluateIslandPointerState({
    relX: CENTER_X,
    relY: 212,
    canvasWidth: CANVAS_WIDTH,
    shape: stackedShape,
    modeKey: 'notif-toast',
    openMode: 'On hover',
    isHoveringNotch: false,
  });
  assert.equal(below.shouldIgnoreMouse, true);
  assert.equal(below.shouldExpand, false);
  assert.equal(below.shouldYield, false);
});
