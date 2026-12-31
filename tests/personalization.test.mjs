import test from 'node:test';
import assert from 'node:assert/strict';
import { behaviors, expressions, eyePalette } from '../src/wardrobe/personalization.mjs';

test('both sets of eye colors are preserved, including both shades of mint', () => {
  const colors = eyePalette(true, '#FFFFFF');
  assert.equal(new Set(colors.map(c => c.hex)).size, 11);
  assert.equal(colors.length, 11);
  assert.deepEqual(colors.filter(c => c.name === 'Mint').map(c => c.hex), ['#a7f3d0', '#34d399']);
  assert.deepEqual(eyePalette(false, '#00DDFF').at(-1), { name: 'Custom', hex: '#00ddff', label: 'Custom' });
  assert.equal(eyePalette(false, 'invalid').length, 11);
});

test('all nine island expressions and three preferences have distinct keys and translated labels', () => {
  assert.equal(new Set(expressions.map(([id]) => id)).size, 9);
  assert.deepEqual(behaviors.map(([id]) => id), ['roboEyesVisible', 'blinkingEnabled', 'soundEffects']);
  for (const [id, tr, en] of [...expressions, ...behaviors]) assert.ok(id && tr && en);
});
