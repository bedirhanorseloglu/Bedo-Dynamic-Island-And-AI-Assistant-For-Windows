import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_FALLBACK_CHAIN,
  PREFERRED_FAST_GEMINI,
  DEFAULT_GEMINI_AUDIO_TRANSCRIPTION_MODELS,
  parseGeminiVersionTuple,
  compareGeminiVersionTuples,
  rankGeminiModels,
  isGeminiAuthError,
  isGeminiModelUnavailableError,
} = require('../electron/gemini-models.cjs');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('gemini-models exports canonical 3.5-flash-lite defaults and fallback chains', () => {
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.5-flash-lite');
  assert.deepEqual(DEFAULT_GEMINI_FALLBACK_CHAIN, [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
  ]);
  assert.deepEqual(PREFERRED_FAST_GEMINI, [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
  ]);
  assert.deepEqual(DEFAULT_GEMINI_AUDIO_TRANSCRIPTION_MODELS, [
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
  ]);
});

test('parseGeminiVersionTuple and compareGeminiVersionTuples sort higher versions first', () => {
  assert.deepEqual(parseGeminiVersionTuple('gemini-3.5-flash-lite'), [3, 5]);
  assert.deepEqual(parseGeminiVersionTuple('gemini-flash-latest'), [0]);
  assert.ok(
    compareGeminiVersionTuples(
      parseGeminiVersionTuple('gemini-3.5-flash-lite'),
      parseGeminiVersionTuple('gemini-2.5-flash')
    ) < 0
  );
});

test('rankGeminiModels ranks 3.x/4.x above 2.5-*, keeps -latest aliases, and filters 1.x/2.0/non-generateContent', () => {
  assert.deepEqual(rankGeminiModels([]), DEFAULT_GEMINI_FALLBACK_CHAIN);

  const ranked = rankGeminiModels([
    { name: 'models/gemini-1.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-4.0-flash-embed-only', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-2.5-flash-native-audio-latest', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.6-flash-preview', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-4.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
  ]);

  assert.equal(ranked.includes('gemini-1.5-flash'), false);
  assert.equal(ranked.includes('gemini-2.0-flash'), false);
  assert.equal(ranked.includes('gemini-2.0-flash-lite'), false);
  assert.equal(ranked.includes('gemini-embedding-001'), false);
  assert.equal(ranked.includes('gemini-4.0-flash-embed-only'), false);
  assert.equal(ranked.includes('gemini-2.5-flash-native-audio-latest'), false);
  assert.equal(ranked.includes('gemini-2.5-pro'), false);

  assert.deepEqual(ranked.slice(0, 3), [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
  ]);
  assert.ok(ranked.indexOf('gemini-4.0-flash-lite') < ranked.indexOf('gemini-2.5-flash'));
  assert.ok(ranked.indexOf('gemini-3.6-flash') < ranked.indexOf('gemini-3.6-flash-preview'));
  assert.ok(ranked.indexOf('gemini-3.6-flash') < ranked.indexOf('gemini-2.5-flash'));

  // String array input also works
  const fromStrings = rankGeminiModels(['models/gemini-2.5-flash', 'models/gemini-3.7-flash']);
  assert.ok(fromStrings.indexOf('gemini-3.7-flash') < fromStrings.indexOf('gemini-2.5-flash'));
});

test('isGeminiAuthError takes strict precedence over isGeminiModelUnavailableError', () => {
  // Auth errors with "not found" in message MUST classify as auth, NEVER model-unavailable
  assert.equal(isGeminiAuthError(403, 'API key not found. Please pass a valid API key.'), true);
  assert.equal(isGeminiModelUnavailableError(403, 'API key not found. Please pass a valid API key.'), false);

  assert.equal(isGeminiAuthError(401, 'model not found'), true);
  assert.equal(isGeminiModelUnavailableError(401, 'model not found'), false);

  const authErr = new Error('403 API key not found');
  assert.equal(isGeminiAuthError(authErr), true);
  assert.equal(isGeminiModelUnavailableError(authErr), false);

  assert.equal(isGeminiAuthError(0, 'API_KEY_INVALID'), true);
  assert.equal(isGeminiModelUnavailableError(0, 'API_KEY_INVALID'), false);

  // Regression: SDK/API error objects with string .status alongside numeric .code/.statusCode
  // and prefixed 401/403 messages must still classify auth before 404/NOT_FOUND (matching Python)
  assert.equal(isGeminiAuthError({ code: 403, status: 'NOT_FOUND', message: 'forbidden' }), true);
  assert.equal(isGeminiModelUnavailableError({ code: 403, status: 'NOT_FOUND', message: 'forbidden' }), false);
  assert.equal(isGeminiModelUnavailableError({ code: 404, status: 'FAILED_PRECONDITION', message: 'bad' }), true);
  assert.equal(isGeminiAuthError('Error: 403 Forbidden'), true);
  assert.equal(isGeminiAuthError({ status: 'NOT_FOUND', message: '403 Forbidden' }), true);
  assert.equal(isGeminiModelUnavailableError({ status: 'NOT_FOUND', message: '403 Forbidden' }), false);
  assert.equal(isGeminiAuthError('Upstream returned 401: bad token'), true);

  // Model-unavailable 404 NOTFOUND errors
  const notFoundMsg =
    'This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite.';
  assert.equal(isGeminiAuthError(404, notFoundMsg), false);
  assert.equal(isGeminiModelUnavailableError(404, notFoundMsg), true);
  assert.equal(isGeminiModelUnavailableError(0, 'NOTFOUND'), true);
  assert.equal(isGeminiModelUnavailableError(0, 'NOT_FOUND'), true);
  assert.equal(isGeminiModelUnavailableError(400, 'not supported for generateContent'), true);
});

test('Static checks on electron/main.cjs, electron/gemini-models.cjs, and scripts/prepare-release.cjs', () => {
  const mainPath = path.join(REPO_ROOT, 'electron', 'main.cjs');
  const helperPath = path.join(REPO_ROOT, 'electron', 'gemini-models.cjs');
  const preparePath = path.join(REPO_ROOT, 'scripts', 'prepare-release.cjs');

  const mainSrc = fs.readFileSync(mainPath, 'utf8');
  const helperSrc = fs.readFileSync(helperPath, 'utf8');
  const prepareSrc = fs.readFileSync(preparePath, 'utf8');

  // Helper is required by main.cjs
  assert.match(mainSrc, /require\(['"]\.\/gemini-models\.cjs['"]\)/);

  // Zero deprecated gemini-2.0-flash references in main.cjs or helper
  assert.equal(mainSrc.includes('gemini-2.0-flash'), false, 'Found deprecated gemini-2.0-flash in electron/main.cjs');
  assert.equal(helperSrc.includes('gemini-2.0-flash'), false, 'Found deprecated gemini-2.0-flash in electron/gemini-models.cjs');

  // saveSettingsToDisk clears Gemini caches when geminiApiKey changes
  const saveFnMatch = mainSrc.match(/function saveSettingsToDisk\([\s\S]*?\n\}/);
  assert.ok(saveFnMatch, 'Could not locate saveSettingsToDisk in electron/main.cjs');
  const saveFnBody = saveFnMatch[0];
  assert.match(saveFnBody, /prevGeminiKey/);
  assert.match(saveFnBody, /_lastWorkingModel\.gemini\s*=\s*['"]['"]/);
  assert.match(saveFnBody, /_discoveredModelCache/);
  assert.match(saveFnBody, /_modelCooldownUntil/);

  // Brand guardrail: zero forbidden icon / emoji in touched files
  const forbiddenIcon = 'Spar' + 'kles';
  const forbiddenEmoji = '\u2728';
  for (const [label, src] of [
    ['electron/main.cjs', mainSrc],
    ['electron/gemini-models.cjs', helperSrc],
  ]) {
    assert.equal(src.includes(forbiddenIcon), false, `Found forbidden icon in ${label}`);
    assert.equal(src.includes(forbiddenEmoji), false, `Found forbidden emoji in ${label}`);
  }

  // prepare-release.cjs minifies all top-level electron/*.cjs files (including gemini-models.cjs)
  assert.match(prepareSrc, /readdirSync\(ELECTRON_SRC/);
  assert.match(prepareSrc, /\\\.\(cjs\|js\|mjs\)\$/);
});
