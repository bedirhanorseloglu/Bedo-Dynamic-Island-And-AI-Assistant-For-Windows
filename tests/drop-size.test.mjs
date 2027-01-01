import test from 'node:test';
import assert from 'node:assert/strict';
import { dropSize } from '../src/drop/dropSize.mjs';

test('file list and preview use the selected decimal separator', () => {
  assert.equal(dropSize(19456,'tr'),'19,0 KB');
  assert.equal(dropSize(19456,'en'),'19.0 KB');
  assert.equal(dropSize(1024 ** 2,'tr'),'1,0 MB');
  assert.equal(dropSize(1024 ** 3,'tr'),'1,00 GB');
  assert.equal(dropSize(undefined,'tr'),'0 B');
});
