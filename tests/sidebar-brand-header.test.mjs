import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBrandVersion } from '../src/components/settings-brand/brandVersionFormat.mjs';

test('formatBrandVersion prefixes version cleanly without duplicating v', () => {
  assert.equal(formatBrandVersion('1.0.15'), 'v1.0.15');
  assert.equal(formatBrandVersion('v1.0.15'), 'v1.0.15');
  assert.equal(formatBrandVersion('V1.0.15'), 'v1.0.15');
});

test('formatBrandVersion uses fallbackVersion when appVersion is empty', () => {
  assert.equal(formatBrandVersion('', '1.0.15'), 'v1.0.15');
  assert.equal(formatBrandVersion(null, '1.0.15'), 'v1.0.15');
  assert.equal(formatBrandVersion('', ''), 'v1.0');
});
