import test from 'node:test'
import assert from 'node:assert/strict'
import { compactWidth } from '../src/music/compactWidth.mjs'

test('lyrics reserve only the cover, gap and insets within the shell', () => {
  for (const measured of [179, 222, 279]) {
    assert.equal(compactWidth(measured) + 18, measured + 24 + 9 + 28)
  }
})

test('compact media respects the native minimum and dock limit', () => {
  assert.equal(compactWidth(0), 222)
  assert.equal(compactWidth(184.5), 228)
  assert.equal(compactWidth(800), 322)
})
