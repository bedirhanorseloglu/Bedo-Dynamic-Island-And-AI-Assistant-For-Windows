import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createRequire} from 'node:module'
import {checkUpdates} from '../electron/update-channel.cjs'
import {storeVersion, verifyStage, artifactBuildCompleted} from '../scripts/store-release.cjs'
import {resolveUpdateTilePresentation} from '../src/components/control-menu/controlMenuState.mjs'
import config from '../scripts/store.cjs'

const require = createRequire(import.meta.url)

test('Store opens official updates page without invoking the NSIS updater', async () => {
  const urls = []
  const result = await checkUpdates({packaged:true, store:true,
    openExternal: url => urls.push(url), updater: {checkForUpdates:assert.fail}})
  assert.deepEqual(urls, ['ms-windows-store://downloadsandupdates'])
  assert.equal(result.status.state, 'store')
  assert.equal(resolveUpdateTilePresentation({updateState:result.status}).label, 'Microsoft Store')
})

test('failure never reports an up-to-date installation and desktop uses its own channel', async () => {
  for (const store of [true,false]) {
    const result = await checkUpdates({store, packaged:true, openExternal:async () => {throw Error('offline')}})
    assert.equal(result.ok,false)
    assert.equal(resolveUpdateTilePresentation({updateState:result.status,langCode:'tr'}).label,'Tekrar dene')
  }
  let checked = false
  const result = await checkUpdates({store:false, packaged:true, openExternal:assert.fail,
    updater:{checkForUpdates:async () => {checked=true}}, status:()=>({state:'downloaded'})})
  assert.ok(checked)
  assert.equal(result.status.state,'downloaded')
})

test('Store version is the stable desktop version with a reserved zero revision', async () => {
  assert.equal(storeVersion('1.10.22'),'1.10.22.0')
  for (const value of ['1.2.3-beta','0.1.2','1.2.65536','1.0.0.1','01.1.2']) {
    assert.throws(() => storeVersion(value))
  }
  const {resolveFunction} = require('app-builder-lib/out/util/resolve')
  assert.equal(await resolveFunction('commonjs', config.artifactBuildCompleted, 'artifactBuildCompleted', process.cwd()), artifactBuildCompleted)
})

test('reject stale renderer, runtime, version and native files in either package', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'Bedo parity '))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  for (const [name,data] of Object.entries({
    'dist/index.html':'home', 'build/release-stage/electron/watch.exe':'native',
    'build/release-stage/bedo-runtime/main.pyc':'runtime', 'resources/bedo-runtime/main.pyc':'runtime',
    'app/dist/index.html':'home', 'app/electron/watch.exe':'native', 'app/package.json':'{"version":"1.2.3"}',
  })) {
    fs.mkdirSync(path.dirname(path.join(root,name)),{recursive:true})
    fs.writeFileSync(path.join(root,name),data)
  }
  const dir=path.join(root,'resources')
  await require('@electron/asar').createPackageWithOptions(path.join(root,'app'),path.join(dir,'app.asar'),{unpack:'*.exe'})
  verifyStage(dir,'1.2.3',root)
  assert.throws(()=>verifyStage(dir,'1.2.4',root), /version/)
  for (const name of ['dist/index.html','build/release-stage/electron/watch.exe','resources/bedo-runtime/main.pyc']) {
    const file=path.join(root,name)
    const original=fs.readFileSync(file)
    fs.writeFileSync(file,'old')
    assert.throws(()=>verifyStage(dir,'1.2.3',root), /mismatch/)
    fs.writeFileSync(file,original)
  }
})
