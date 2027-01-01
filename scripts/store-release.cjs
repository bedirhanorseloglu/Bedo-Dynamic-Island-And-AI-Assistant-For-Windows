'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

function storeVersion(version) {
  if (!/^[1-9]\d*\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
      version.split('.').some(n => Number(n) > 65535)) {
    throw new Error('Invalid Microsoft Store version: ' + version)
  }
  return version + '.0'
}

function verifyStage(resources, version, root = path.resolve(__dirname, '..')) {
  const asar = require('@electron/asar')
  const archive = path.join(resources, 'app.asar')
  const packaged = JSON.parse(asar.extractFile(archive, 'package.json'))
  if (packaged.version !== version) throw new Error('Unexpected app.asar version ' + packaged.version)
  for (const [folder, source] of [['dist', 'dist'], ['electron', 'build/release-stage/electron']]) {
    const dir = path.join(root, source)
    for (const name of fs.readdirSync(dir, { recursive: true })) {
      const file = path.join(dir, name)
      if (!fs.statSync(file).isFile()) continue
      const packed = asar.extractFile(archive, path.join(folder, name))
      if (!packed.equals(fs.readFileSync(file))) throw new Error('Release content mismatch: ' + file)
    }
  }
  const runtime = path.join(root, 'build/release-stage/bedo-runtime')
  for (const name of fs.readdirSync(runtime, { recursive: true })) {
    const source = path.join(runtime, name)
    if (!fs.statSync(source).isFile()) continue
    if (!fs.readFileSync(path.join(resources, 'bedo-runtime', name)).equals(fs.readFileSync(source))) {
      throw new Error('Runtime content mismatch: ' + name)
    }
  }
}

function artifactBuildCompleted({ file }) {
  if (!/\.(msix|appx)$/i.test(file)) return
  const { appx } = require('./store.cjs')
  const { version } = require('../package.json')
  const expected = storeVersion(version)
  const resources = path.join(path.dirname(file), 'win-unpacked', 'resources')
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', path.join(__dirname, 'verify-msix.ps1'), path.resolve(file), resources,
    appx.identityName, appx.publisher, expected, appx.applicationId],
  { windowsHide: true, stdio: 'inherit' })
}

module.exports = { storeVersion, verifyStage, artifactBuildCompleted }
