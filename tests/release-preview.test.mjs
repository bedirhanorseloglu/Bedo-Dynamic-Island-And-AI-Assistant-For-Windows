import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RELEASES } from '../src/releases/releasesData.mjs';
import { getPreview, getPreviewSlides, previewCatalog } from '../src/releases/previewCatalog.mjs';

test('1.1.0 opens with the redesign and excludes unlisted features in both languages', () => {
  const release = RELEASES.find(item => item.version === '1.1.0');
  assert.equal(release.highlights[0].preset, 'redesign');
  const previews = release.highlights.map(item => getPreview(item.preset));
  assert.doesNotMatch(JSON.stringify([release, previews]), /whatsapp|wa-|clipboard|pano|codex|agentScene|ai aktivitesi|ai activity/i);
});

test('every release card has an imported scene and selectable TR and EN steps', () => {
  const read = file => readFileSync(new URL('../src/components/whats-new/' + file + '.jsx', import.meta.url), 'utf8');
  const player = read('WhatsNewVisualStage');
  const modules = [...player.matchAll(/import \* as (\w+) from '\.\/([^']+)'/g)];
  const sources = modules.filter(([, name]) => player.includes('...' + name)).map(([, , file]) => read(file));
  for (const release of RELEASES) {
    const slides = getPreviewSlides(RELEASES, release.version);
    assert.deepEqual(slides.map(s => s.id), release.highlights.map(s => s.id));
    for (const item of slides) {
      const { component, steps } = getPreview(item.preset);
      assert.equal(sources.filter(s => s.includes('export function ' + component + '(')).length, 1, component);
      assert.ok(steps.length >= 2, item.preset);
      for (const step of steps) assert.ok(step.tr.trim() && step.en.trim(), item.preset);
    }
  }
  for (const file of ['WhatsNewPage', 'WhatsNewModal', 'ReleaseShowcaseCanvas']) {
    assert.match(read(file), /<WhatsNewVisualStage\b/);
  }
});

test('no missing, repeated or inherited scene can silently replace another', () => {
  assert.throws(() => getPreview('missing'));
  assert.throws(() => getPreview('constructor'));
  assert.throws(() => getPreviewSlides(RELEASES, 'missing'));
  const item = RELEASES[0].highlights[0];
  assert.throws(() => getPreviewSlides([{ version: 'test', highlights: [item, item] }], 'test'));
});

test('a fifth card is included in order without wrapping', () => {
  const highlights = Object.keys(previewCatalog).slice(0, 5).map(preset => ({ preset }));
  assert.equal(highlights.length, 5);
  assert.deepEqual(getPreviewSlides([{ version: 'test', highlights }], 'test'), highlights);
});

test('DropShare concept keeps both directions outside published releases', async () => {
  const { dropConcept } = await import('../src/releases/dropConcept.mjs');
  const slides = getPreviewSlides([dropConcept], 'concept');
  assert.deepEqual(slides.map(s => s.preset), ['drop-receive','drop-whatsapp']);
  for (const slide of slides) {
    const { steps } = getPreview(slide.preset);
    assert.equal(steps.length,4);
    assert.ok(steps.every(s => s.tr && s.en));
    assert.ok(!RELEASES.some(r => r.highlights.some(h => h.preset === slide.preset)));
  }
});
