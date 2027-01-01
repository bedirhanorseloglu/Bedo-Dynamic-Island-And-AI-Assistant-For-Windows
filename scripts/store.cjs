const { build } = require('../package.json')

// Only the Store submission is signed by Microsoft. Keep GitHub and NSIS separate.
module.exports = {
  appId: build.appId,
  productName: build.productName,
  files: build.files,
  asar: build.asar,
  afterPack: build.afterPack,
  artifactBuildCompleted: './scripts/store-release.cjs',
  asarUnpack: build.asarUnpack,
  extraResources: build.extraResources,
  directories: { output: 'output/store' },
  toolsets: { winCodeSign: '1.1.0' },
  win: { icon: build.win.icon, target: ['appx'], signExecutable: false },
  appx: {
    artifactName: 'Bedo-${version}-${arch}.msix',
    identityName: 'Bedirhanrselolu.Bedo',
    publisher: 'CN=751845D3-7318-48F6-B98D-BC2E2E17D739',
    publisherDisplayName: 'Bedirhan Örseloğlu',
    applicationId: 'Bedo',
    displayName: 'Bedo',
    languages: ['en-US', 'tr-TR'],
    backgroundColor: 'transparent',
    minVersion: '10.0.17763.0',
    maxVersionTested: '10.0.26100.0',
    electronUpdaterAware: false,
    setBuildNumber: false,
  },
}
