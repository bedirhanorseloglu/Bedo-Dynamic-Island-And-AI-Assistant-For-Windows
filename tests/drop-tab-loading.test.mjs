import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');

test('Drop is bundled eagerly but only mounts on tab selection', () => {
  const app = source('App.jsx');
  assert.match(app, /import DropShareTab from ['"]\.\/components\/DropShareTab\.jsx['"]/);
  assert.match(app, /activeTab === 'drop' && <DropShareTab\s+notifications=\{[^}]+\}\s+visible=\{islandMode==='expanded'\}\s+position=\{transferPosition\}\s*\/>/);
});

test('render errors do not automatically reload the window', () => {
  const main = source('main.jsx');
  assert.doesNotMatch(main, /recoverMissingModule/);
  assert.doesNotMatch(main.split('componentDidCatch(')[1].split('render()')[0], /\.reload\(/);
});
