import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import store from '../scripts/store.cjs'
import {createRequire} from 'node:module'

const pkg = createRequire(import.meta.url)('../package.json')

test('Store packaging stays separate from signed NSIS distribution', () => {
  assert.deepEqual(store.win.target, ['appx'])
  assert.equal(store.publish, undefined)
  assert.match(pkg.scripts['dist:store'], /--publish never$/)
  assert.equal(store.appx.electronUpdaterAware, false)
  assert.equal(store.appx.setBuildNumber, false)
  assert.equal(pkg.build.forceCodeSigning, true)
  assert.deepEqual(pkg.build.win.target, ['nsis'])
  assert.notEqual(store.directories.output, pkg.build.directories.output)
})

test('Bedo uses the reserved Store identity and correctly sized tile assets', () => {
  assert.equal(store.appx.identityName, 'Bedirhanrselolu.Bedo')
  assert.equal(store.appx.publisher, 'CN=751845D3-7318-48F6-B98D-BC2E2E17D739')
  assert.equal(store.appx.publisherDisplayName, 'Bedirhan Örseloğlu')
  for (const [name,w,h] of [['StoreLogo',50,50],['Square44x44Logo',44,44],
    ['Square150x150Logo',150,150],['Wide310x150Logo',310,150]]) {
    const png = readFileSync(new URL('../build/appx/' + name + '.png', import.meta.url))
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)], [w,h])
  }
})
