import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { RELEASES } from '../src/releases/releasesData.mjs';
import { getPreviewSlides } from '../src/releases/previewCatalog.mjs';

const [version = RELEASES[0].version, output = 'preview/Bedo-' + version + '.html', preset] = process.argv.slice(2);
const concept = version === 'concept'
  ? (await import('../src/releases/dropConcept.mjs')).dropConcept : null;
const slides = getPreviewSlides(concept ? [concept] : RELEASES, version);
if (preset && !slides.some(item => item.preset === preset)) throw new Error('Unknown preview: ' + preset);
if (!output.endsWith('.html')) throw new Error('Expected an .html output path');

const result = await build({
  entryPoints: ['src/components/whats-new/StandalonePreview.jsx'],
  bundle: true, write: false, outfile: 'preview.js', minify: true,
  define: {
    __PREVIEW_CONCEPT__: JSON.stringify(concept),
    __PREVIEW_VERSION__: JSON.stringify(version),
    __PREVIEW_PRESET__: JSON.stringify(preset || ''),
    'import.meta.env.BASE_URL': '"./"', 'import.meta.env.DEV': 'false',
  },
  loader: { '.js': 'jsx', '.svg': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl', '.woff2': 'dataurl' },
  external: ['/fonts/*'],
});
const file = ext => result.outputFiles.find(item => item.path.endsWith(ext)).text;
const html = `<!doctype html><html lang="tr" data-theme="dark"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Bedo / ${concept ? 'DropShare + WhatsApp' : 'v' + version}</title>
<style>${file('.css')}</style><body><div id="root"></div>
<script>${file('.js').replaceAll('</script', '<\\/script')}</script></body></html>`;
await mkdir(dirname(resolve(output)), { recursive: true });
await writeFile(output, html);
console.log(resolve(output));
