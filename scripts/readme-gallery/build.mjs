// Run from the project root with node scripts/readme-gallery/build.mjs.
import { build } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { getPreview } from '../../src/releases/previewCatalog.mjs';
import { RELEASES } from '../../src/releases/releasesData.mjs';

for (const release of RELEASES) {
  for (const { preset } of release.highlights) getPreview(preset);
}
const result = await build({
  configFile: false, base: './', esbuild: { jsx: 'automatic' },
  build: {
    write: false, assetsInlineLimit: 10_000_000, cssCodeSplit: false,
    rollupOptions: {
      input: 'scripts/readme-gallery/main.jsx',
      output: { inlineDynamicImports: true },
    },
  },
});
const js = result.output.find(item => item.type === 'chunk').code;
const css = result.output.find(item => item.fileName.endsWith('.css')).source;
const html = `<!doctype html>
<html lang="en" data-theme="dark"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bedo for Windows | Interactive demos</title>
<style>${css}</style></head>
<body><div id="root"></div>
<script type="module">${js.replaceAll('</script', '<\\/script')}</script></body></html>`;
await mkdir('docs/demos', { recursive: true });
await writeFile('docs/demos/index.html', html);
