import test from 'node:test';
import assert from 'node:assert/strict';
import { noteListEntry, nextNoteIndex } from '../src/notes/noteList.mjs';

test('list uses first two nonempty lines including notes without titles', () => {
  assert.deepEqual(noteListEntry({ text: '\n Hafta sonu \r\n\n  Kahvaltı\nSergi' }, 'Not 1'),
    { label: 'Hafta sonu', detail: 'Kahvaltı', hasFiles: false });
});

test('empty and attachment-only notes keep their numbered labels', () => {
  assert.deepEqual(noteListEntry({ text: ' ' }, 'Not 2'), { label: 'Not 2', detail: '', hasFiles: false });
  const attachments = [{ name: 'gezi.pdf' }];
  assert.deepEqual(noteListEntry({ attachments }, 'Not 3'),
    { label: 'Not 3', detail: 'gezi.pdf', hasFiles: true });
  assert.equal(noteListEntry({ text: 'A\nB', attachments }).detail, 'B');
});

test('keyboard navigation wraps and ignores unrelated keys', () => {
  assert.equal(nextNoteIndex('ArrowUp', 0, 3), 2);
  assert.equal(nextNoteIndex('ArrowDown', 2, 3), 0);
  assert.equal(nextNoteIndex('Home', 1, 3), 0);
  assert.equal(nextNoteIndex('End', 1, 3), 2);
  assert.equal(nextNoteIndex('ArrowUp', 0, 1), 0);
  assert.equal(nextNoteIndex('End', 0, 0), null);
  assert.equal(nextNoteIndex('Enter', 1, 3), null);
});
