import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { createWebRagEngine } = require('../electron/web-rag-engine.cjs');

test('web-rag-engine sanitizeModelAnswer strips internal verification tags and XML wrappers', () => {
  const { sanitizeModelAnswer } = createWebRagEngine();
  assert.equal(sanitizeModelAnswer('[DOĞRULANMIŞ] Merhaba'), 'Merhaba');
  assert.equal(sanitizeModelAnswer('[VERIFIED] Hello <sources>x</sources>'), 'Hello x');
});

test('web-rag-engine _extractDomainLabel extracts clean hostnames without www', () => {
  const { _extractDomainLabel } = createWebRagEngine();
  assert.equal(_extractDomainLabel('https://www.reuters.com/world/story'), 'reuters.com');
  assert.equal(_extractDomainLabel('https://docs.github.com/en'), 'docs.github.com');
  assert.equal(_extractDomainLabel('not-a-url'), '');
});

test('web-rag-engine exposes canonical Gemini agent function declarations', () => {
  const { GEMINI_AGENT_FUNCTION_DECLARATIONS } = createWebRagEngine();
  assert.ok(Array.isArray(GEMINI_AGENT_FUNCTION_DECLARATIONS));
  const names = GEMINI_AGENT_FUNCTION_DECLARATIONS.map((d) => d.name);
  assert.ok(names.includes('web_search'));
  assert.ok(names.includes('read_webpage'));
});
