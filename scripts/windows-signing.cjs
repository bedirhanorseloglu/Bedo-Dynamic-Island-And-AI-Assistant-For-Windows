const { execFileSync } = require('node:child_process')
const { statSync } = require('node:fs')
const path = require('node:path')

function signingArgs(env) {
  const thumbprint = env.BEDO_CERT_SHA1?.replace(/\s/g, '').toUpperCase()
  const file = env.WIN_CSC_LINK || env.CSC_LINK
  if (thumbprint && file) throw new Error('Select one signing identity only.')
  if (thumbprint) {
    if (!/^[A-F0-9]{40}$/.test(thumbprint)) throw new Error('Invalid BEDO_CERT_SHA1.')
    return ['--config.win.signtoolOptions.certificateSha1=' + thumbprint]
  }
  if (!file) throw new Error('Kod imzalama sertifikası bulunamadı. BEDO_CERT_SHA1 veya WIN_CSC_LINK gerekli.')
  if (path.isAbsolute(file) && !statSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Signing certificate file not found.')
  }
  return []
}

function packageWindows(uploadDraft = false) {
  const args = signingArgs(process.env)
  // Build both channels from one immutable stage before any GitHub draft upload.
  const { storeVersion } = require('./store-release.cjs')
  const { version } = JSON.parse(require('node:fs').readFileSync('package.json', 'utf8'))
  storeVersion(version)
  execFileSync(process.execPath, [
    require.resolve('electron-builder/cli.js'), '--config', 'scripts/store.cjs',
    '--win', 'appx', '--x64', '--publish', 'never',
  ], { stdio: 'inherit', windowsHide: true })
  execFileSync(process.execPath, [
    require.resolve('electron-builder/cli.js'), '--win', 'nsis', '--x64', ...args,
    '--publish', uploadDraft ? 'always' : 'never',
  ], { stdio: 'inherit', windowsHide: true })
}

function verify(file) {
  const result = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference = 'Stop'
    $env:PSModulePath = "$PSHOME\\Modules"
    $s = Get-AuthenticodeSignature -LiteralPath $env:BEDO_VERIFY_FILE
    if ($s.Status -ne 'Valid' -or $s.SignatureType -ne 'Authenticode' -or !$s.TimeStamperCertificate) {
      throw "Expected trusted timestamped Authenticode signature. Status $($s.Status)"
    }
    $s.SignerCertificate.Thumbprint
  `], { env: { ...process.env, BEDO_VERIFY_FILE: path.resolve(file) }, encoding: 'utf8', windowsHide: true })
  const thumbprint = result.trim().toUpperCase()
  if (!/^[A-F0-9]{40}$/.test(thumbprint) ||
      (process.env.BEDO_CERT_SHA1 && thumbprint !== process.env.BEDO_CERT_SHA1.replace(/\s/g, '').toUpperCase())) {
    throw new Error('Unexpected Windows signing identity.')
  }
  console.log('Verified Authenticode:', path.basename(file), thumbprint)
}

exports.signingArgs = signingArgs
exports.packageWindows = packageWindows
exports.afterSign = async ({appOutDir, electronPlatformName}) => {
  if (electronPlatformName !== 'win32') return
  verify(path.join(appOutDir, 'Bedo.exe'))
}
exports.artifactBuildCompleted = async ({file}) => {
  if (/\.exe$/i.test(file)) verify(file)
}

if (require.main === module) {
  try {
    switch (process.argv[2]) {
      case 'check':
        signingArgs(process.env)
        console.log('Signing configuration selected. Trust is checked during packaging.')
        break
      case 'package': packageWindows(); break
      case 'verify': verify(process.argv[3]); break
      default: throw new Error('Expected check, package or verify <file>.')
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
