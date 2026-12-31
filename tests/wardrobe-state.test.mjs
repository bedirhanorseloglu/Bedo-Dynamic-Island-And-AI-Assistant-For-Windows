import test from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeState } from '../src/wardrobe/wardrobeState.mjs';
import { getOutfitsByCategory, OUTFIT_CATALOG } from '../src/wardrobe/outfitCatalog.mjs';
import { resolveEffectiveOutfit } from '../src/wardrobe/holidayCatalog.mjs';

const winter = new Date(2026, 11, 31);
const settings = { outfit: 'Cat', bodyColor: 'Sky', eyeColorHex: '#c4b5fd', seasonalOutfits: true, countryCode: 'TR' };

test('character choices have unique IDs, both translations and work as saved outfits', () => {
  assert.equal(new Set(OUTFIT_CATALOG.map(item => item.id)).size, OUTFIT_CATALOG.length);
  const choices = getOutfitsByCategory('characters');
  assert.ok(choices.length >= 10);
  for (const { id, label } of choices) {
    assert.ok(label.tr && label.en);
    assert.equal(wardrobeState({ outfit: id }).current, id);
  }
});

test('trying a character during a holiday preserves the saved outfit and colors', () => {
  const { appearance, current, saved } = wardrobeState(settings, 'Pilot', winter);
  assert.equal(current, 'Santa');
  assert.equal(saved.id, 'Cat');
  assert.equal(appearance.outfit, 'Pilot');
  assert.equal(appearance.bodyColor, 'Sky');
  assert.equal(appearance.eyeColorHex, '#c4b5fd');
  assert.equal(wardrobeState(settings, null, winter).appearance.outfit, 'Santa');
  assert.equal(wardrobeState({ ...settings, seasonalOutfits: false }, null, winter).current, 'Cat');
});

test('saving a character during a special day takes effect when automatic dressing ends', () => {
  const updated = { ...settings, outfit: 'Pilot' };
  const active = wardrobeState(updated, null, winter);
  assert.equal(active.saved.category, 'characters');
  assert.equal(active.saved.id, 'Pilot');
  assert.equal(active.appearance.outfit, 'Santa');
  for (const state of [
    wardrobeState({ ...updated, seasonalOutfits: false }, null, winter),
    wardrobeState(updated, null, new Date(2027, 2, 5)),
  ]) {
    assert.equal(state.holiday, null);
    assert.equal(state.appearance.outfit, 'Pilot');
    assert.equal(state.appearance.bodyColor, settings.bodyColor);
    assert.equal(state.appearance.eyeColorHex, settings.eyeColorHex);
  }
});

test('wardrobe follows island across regional and global holidays and normal days', () => {
  for (const countryCode of ['TR', 'US', 'AUTO']) {
    for (const date of [winter, new Date(2026, 9, 29), new Date(2026, 2, 5)]) {
      assert.equal(wardrobeState({ ...settings, countryCode }, null, date).current,
        resolveEffectiveOutfit('Cat', true, countryCode, date));
    }
  }
});

test('missing and legacy settings keep the original Night and White look', () => {
  for (const outfit of [undefined, 'Best', 'unknown']) {
    const { appearance } = wardrobeState({ outfit });
    assert.equal(appearance.outfit, 'None');
    assert.equal(appearance.bodyColor, 'Night');
    assert.equal(appearance.eyeColorHex, '#ffffff');
  }
});
