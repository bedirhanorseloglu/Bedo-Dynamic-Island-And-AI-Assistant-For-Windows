import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverMissingChunk } from '../src/renderer/chunkRecovery.mjs';

const root = 'file:///C:/Masa%C3%BCst%C3%BC/Bedo%20App/dist/';
const failure = url => new TypeError('Failed to fetch dynamically imported module: ' + url);

test('a missing local chunk reloads once across renderer restarts', () => {
  const entries = new Map();
  let count = 0;
  const host = {
    location: { protocol: 'file:', href: root + 'index.html?settings', reload: () => count++ },
    sessionStorage: { getItem: key => entries.get(key), setItem: (k, v) => entries.set(k, v) },
  };
  const error = failure(root + 'assets/PerfMonitorTab-old.js');
  assert.equal(recoverMissingChunk(error, host), true);
  assert.equal(recoverMissingChunk(error, host), false);
  assert.equal(count, 1);
  assert.equal(recoverMissingChunk(failure(root + 'assets/PerfMonitorTab-next.js'), host), true);
});

test('ordinary errors, unrelated paths and blocked storage keep the error screen', () => {
  const host = { location: { protocol: 'file:', href: root + 'index.html' } };
  assert.equal(recoverMissingChunk(new Error('render'), host), false);
  assert.equal(recoverMissingChunk(failure(root + 'other/test.js'), host), false);
  assert.equal(recoverMissingChunk(failure(root + 'assets/test.js'), host), false);
});
