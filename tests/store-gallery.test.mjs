import test from 'node:test'
import assert from 'node:assert/strict'
import { frames } from '../scripts/store-gallery/frames.mjs'
import { getPreview } from '../src/releases/previewCatalog.mjs'

test('Store gallery uses bilingual production states in a stable order', () => {
  assert.equal(frames.length, 6)
  assert.equal(new Set(frames.map(([name]) => name)).size, frames.length)
  frames.forEach(([name, preset, step, hue, ...copy], i) => {
    assert.equal(Number(name.slice(0,2)), i+1)
    assert.ok(getPreview(preset).steps[step])
    assert.ok(hue >= 0 && hue < 360)
    assert.equal(copy.length, 3)
    for (const pair of copy) {
      assert.equal(pair.length, 2)
      assert.ok(pair.every(line => line.trim() && !/[·•;]/.test(line)))
    }
  })
})
