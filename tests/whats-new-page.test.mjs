import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatReleaseDate,
  formatStepNumber,
  pickLocalizedSteps,
  pickLocalizedText,
  resolveSelectedRelease,
  stepHighlightIndex,
} from '../src/releases/whatsNewViewModel.mjs';
import { RELEASES } from '../src/releases/releasesData.mjs';

test('pickLocalizedText selects Turkish or English with safe fallback', () => {
  assert.equal(pickLocalizedText({ tr: 'Merhaba', en: 'Hello' }, 'tr'), 'Merhaba');
  assert.equal(pickLocalizedText({ tr: 'Merhaba', en: 'Hello' }, 'en'), 'Hello');
  assert.equal(pickLocalizedText({ en: 'Only EN' }, 'tr'), 'Only EN');
  assert.equal(pickLocalizedText('Plain string', 'tr'), 'Plain string');
  assert.equal(pickLocalizedText(null, 'tr'), '');
});

test('formatReleaseDate formats ISO dates cleanly in TR and EN', () => {
  const trDate = formatReleaseDate('2026-12-27', 'tr');
  const enDate = formatReleaseDate('2026-12-27', 'en');
  assert.ok(trDate.includes('2026') && trDate.includes('27'));
  assert.ok(enDate.includes('2026') && enDate.includes('27'));
  assert.equal(formatReleaseDate('', 'tr'), '');
});

test('resolveSelectedRelease returns matching version or falls back to latest', () => {
  const releases = [{ version: '1.0.15' }, { version: '1.0.14' }];
  assert.equal(resolveSelectedRelease(releases, '1.0.14')?.version, '1.0.14');
  assert.equal(resolveSelectedRelease(releases, '9.9.9')?.version, '1.0.15');
  assert.equal(resolveSelectedRelease([], '1.0.15'), null);
});

test('stepHighlightIndex clamps cleanly within bounds', () => {
  assert.equal(stepHighlightIndex(0, -1, 4), 0);
  assert.equal(stepHighlightIndex(0, 1, 4), 1);
  assert.equal(stepHighlightIndex(3, 1, 4), 3);
  assert.equal(stepHighlightIndex(2, -1, 4), 1);
  assert.equal(stepHighlightIndex(0, 1, 0), 0);
});

test('formatStepNumber pads single-digit indices', () => {
  assert.equal(formatStepNumber(0), '01');
  assert.equal(formatStepNumber(3), '04');
  assert.equal(formatStepNumber(9), '10');
});

test('pickLocalizedSteps returns separate clean steps and RELEASES copy contains zero semicolons', () => {
  assert.deepEqual(pickLocalizedSteps({ tr: ['Adım 1', 'Adım 2'], en: ['Step 1'] }, 'tr'), ['Adım 1', 'Adım 2']);
  assert.deepEqual(pickLocalizedSteps({ tr: ['Adım 1'], en: ['Step 1', 'Step 2'] }, 'en'), ['Step 1', 'Step 2']);

  for (const rel of RELEASES) {
    assert.ok(!pickLocalizedText(rel.headline, 'tr').includes(';'));
    assert.ok(!pickLocalizedText(rel.headline, 'en').includes(';'));
    for (const h of rel.highlights) {
      for (const lang of ['tr', 'en']) {
        assert.ok(!pickLocalizedText(h.title, lang).includes(';'), `${h.id} title (${lang}) has semicolon`);
        assert.ok(!pickLocalizedText(h.subtitle, lang).includes(';'), `${h.id} subtitle (${lang}) has semicolon`);
        const steps = pickLocalizedSteps(h.howTo, lang);
        assert.ok(steps.length >= 1, `${h.id} howTo (${lang}) should have at least 1 step`);
        for (const step of steps) {
          assert.ok(!step.includes(';'), `${h.id} howTo (${lang}) has semicolon`);
        }
      }
    }
  }
});
