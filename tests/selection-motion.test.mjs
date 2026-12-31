import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionOffset } from '../src/island/selectionMotion.mjs';

test('calendar selection follows local dates across year boundaries', () => {
  const day = position => ({ id: position, position });
  const a = day('2026-12-31');
  const b = day('2027-01-01');
  assert.equal(selectionOffset(a, b), 8);
  assert.equal(selectionOffset(b, a), -8);
  assert.equal(selectionOffset(null, a), null);
  assert.equal(selectionOffset(b, null), null);
});

test('note edits and reordering stay still, replacement and navigation animate', () => {
  const note = { id: 'a', position: 1 };
  assert.equal(selectionOffset(note, { ...note }), null);
  assert.equal(selectionOffset(note, { ...note, position: 0 }), null);
  assert.equal(selectionOffset(note, { id: 'b', position: 1 }), 0);
  assert.equal(selectionOffset(note, { id: 'b', position: 0 }), -8);
});
