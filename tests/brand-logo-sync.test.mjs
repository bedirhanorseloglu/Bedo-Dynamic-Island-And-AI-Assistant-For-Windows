import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('build/icon.png, docs/icon.png, and public/bedo-logo.png are byte-for-byte identical', () => {
  const master = fs.readFileSync(path.join(ROOT, 'build', 'icon.png'));
  const docs = fs.readFileSync(path.join(ROOT, 'docs', 'icon.png'));
  const pub = fs.readFileSync(path.join(ROOT, 'public', 'bedo-logo.png'));
  assert.ok(master.length > 0);
  assert.deepEqual(docs, master);
  assert.deepEqual(pub, master);
});

test('BedoLogoMark imports the single-source-of-truth build/icon.png directly', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'components', 'BedoLogoMark.jsx'), 'utf8');
  assert.match(src, /import\s+brandLogoUrl\s+from\s+['"]\.\.\/\.\.\/build\/icon\.png['"]/);
});

test('SettingsApp uses BedoLogoMark instead of legacy CSS dot eyes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'SettingsApp.jsx'), 'utf8');
  const header = fs.readFileSync(path.join(ROOT, 'src', 'components', 'settings-brand', 'SidebarBrandHeader.jsx'), 'utf8');
  assert.match(src, /<SidebarBrandHeader\b/);
  assert.match(header, /resolveRoboAppearance\(roboAppearance\)/);
  assert.match(header, /<BedoLogoMark[^>]*appearance=\{resolvedRobo\}/);
  assert.doesNotMatch(header, /<div className="brand-robo-icon">\s*<span\s*\/>/);
  assert.doesNotMatch(src, /<div className="brand-robo-icon">\s*<span\s*\/>/);
});

test('App.jsx uses BedoLogoMark for the Bedo AI provider logo', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
  assert.match(src, /if\s*\(normalized === 'bedo'\)\s*\{\s*return\s*<BedoLogoMark\b/);
});

test('index.html references the synced ./bedo-logo.png favicon', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /href="\.\/bedo-logo\.png"/);
});

test('package.json defines sync-logo pointing to existing scripts/sync-brand-logo.py', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['sync-logo'], 'python scripts/sync-brand-logo.py');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'sync-brand-logo.py')));
});
