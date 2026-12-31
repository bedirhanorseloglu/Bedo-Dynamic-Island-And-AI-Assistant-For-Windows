import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyShelf, updateShelf } from '../src/drop/shelfState.mjs';

const a = { id: 'a' };
const b = { id: 'b' };
const initial = updateShelf(emptyShelf, { type: 'initial', files: [a] });
const change = (state, files) => updateShelf(state, { type: 'change', files });

test('opening, cancelling, refreshing a duplicate and clearing stay quiet', () => {
  assert.equal(initial.received, null);
  assert.equal(change(initial, [a]).received, null);
  assert.equal(change(initial, [{ ...a, addedAt: 99 }]).received, null);
  assert.equal(change(initial, []).received, null);
});

test('a replacement at capacity confirms once even if both IPC paths report it', () => {
  const next = change(initial, [b]);
  assert.equal(next.received, 'b');
  assert.equal(change(next, [b]).received, 'b');
  assert.equal(change(updateShelf(next, { type: 'settle' }), [b]).received, null);
  assert.equal(change(next, []).received, null);
});

test('late initial list cannot overwrite a new file', () => {
  const next = change(emptyShelf, [b]);
  assert.equal(next.received, 'b');
  assert.equal(updateShelf(next, { type: 'initial', files: [] }), next);
  assert.equal(change(next, undefined), next);
});
