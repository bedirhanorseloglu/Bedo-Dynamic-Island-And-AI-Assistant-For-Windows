import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  normalizeMode,
  selectNoteAiProvider,
  buildNotePrompt,
  parseNoteAiOutput,
  transformNoteWithAi,
} = require('../electron/note-ai.cjs');

test('normalizeMode maps aliases cleanly', () => {
  assert.equal(normalizeMode('summary'), 'summary');
  assert.equal(normalizeMode('rewrite'), 'polish');
  assert.equal(normalizeMode('format'), 'polish');
  assert.equal(normalizeMode('tasks'), 'actions');
  assert.equal(normalizeMode('unknown'), 'summary');
});

test('selectNoteAiProvider returns first enabled provider with key or null', () => {
  const noop = async () => '';
  assert.equal(
    selectNoteAiProvider({ userSettings: {}, env: {}, calls: { gemini: noop, openai: noop, claude: noop } }),
    null,
  );
  const picked = selectNoteAiProvider({
    userSettings: { geminiEnabled: false, codexApiKey: 'sk-test' },
    env: {},
    calls: { gemini: noop, openai: noop, claude: noop },
  });
  assert.equal(picked?.id, 'openai');
});

test('buildNotePrompt includes mode instructions and forbids emojis/markdown noise', () => {
  const prompt = buildNotePrompt('Bugün toplantıda karar verildi.', 'summary', 'tr');
  assert.match(prompt, /Turkish/);
  assert.match(prompt, /Do not use emojis/);
  assert.match(prompt, /Bugün toplantıda karar verildi\./);
});

test('parseNoteAiOutput strips markdown fences/bold and separates headline + bullets', () => {
  const summary = parseNoteAiOutput('```md\n**Nvidia shares rallied on chip demand.**\n- S&P downgraded to AA-\n- SpaceX plans $250B order\n```', 'summary');
  assert.equal(summary.headline, 'Nvidia shares rallied on chip demand.');
  assert.deepEqual(summary.bullets, ['S&P downgraded to AA-', 'SpaceX plans $250B order']);
  assert.equal(summary.formattedText, 'Nvidia shares rallied on chip demand.\n- S&P downgraded to AA-\n- SpaceX plans $250B order');

  const actions = parseNoteAiOutput('- [ ] Send report\n• Call Alex', 'actions');
  assert.deepEqual(actions.bullets, ['Send report', 'Call Alex']);
});

test('transformNoteWithAi works end-to-end with injected provider and handles missing key', async () => {
  const noKey = await transformNoteWithAi({ text: 'Hello world', userSettings: {}, env: {}, calls: {} });
  assert.equal(noKey.ok, false);
  assert.equal(noKey.reason, 'no_api_key');

  const ok = await transformNoteWithAi({
    text: 'Long messy note about Q4 roadmap and hiring targets.',
    mode: 'summary',
    userSettings: { geminiApiKey: 'AIza-fake' },
    env: {},
    calls: {
      gemini: async () => 'Q4 focuses on roadmap and hiring.\n- Ship v2\n- Hire 2 engineers',
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.provider, 'Gemini');
  assert.equal(ok.headline, 'Q4 focuses on roadmap and hiring.');
  assert.equal(ok.bullets.length, 2);
});
