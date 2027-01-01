import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { signingArgs, artifactBuildCompleted, afterSign } from '../scripts/windows-signing.cjs'

const require = createRequire(import.meta.url)

test('release requires an explicit signing identity', () => {
  assert.throws(() => signingArgs({}), /sertifikası/)
  assert.throws(() => signingArgs({ BEDO_CERT_SHA1: 'bad' }), /Invalid/)
  assert.throws(() => signingArgs({ BEDO_CERT_SHA1: 'a'.repeat(40), WIN_CSC_LINK: 'file' }), /one signing/)
  assert.deepEqual(signingArgs({ BEDO_CERT_SHA1: 'ab '.repeat(20) }),
    ['--config.win.signtoolOptions.certificateSha1=' + 'AB'.repeat(20)])
  assert.deepEqual(signingArgs({ WIN_CSC_LINK: 'certificate.pfx', WIN_CSC_KEY_PASSWORD: 'secret' }), [])
})

test('builder resolves both checks and keeps releases in draft', async () => {
  const {build} = require('../package.json')
  const {resolveFunction} = require('app-builder-lib/out/util/resolve')
  assert.equal(build.forceCodeSigning, true)
  assert.equal(build.publish[0].releaseType, 'draft')
  for (const hook of [afterSign, artifactBuildCompleted]) {
    const name = hook === afterSign ? 'afterSign' : 'artifactBuildCompleted'
    assert.equal(await resolveFunction('commonjs', build[name], name, process.cwd()), hook)
  }
  await artifactBuildCompleted({file:'latest.yml'})
})
