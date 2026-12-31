import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveVoiceProvider } from '../electron/voice-provider.mjs';
import { resolveBedoInitStage } from '../src/bedo/initStageState.mjs';
import { resolveBedoStatusLabel } from '../src/home-layouts/homeLayoutState.mjs';

test('single-provider accounts work without a Gemini key', () => {
  for (const [key, id] of [['openaiApiKey', 'openai'], ['codexApiKey', 'openai'], ['claudeApiKey', 'claude']]) {
    const voice = resolveVoiceProvider({ [key]: ' sample ' });
    assert.equal(voice.id, id);
    assert.equal(voice.ready, true);
    assert.equal(voice.key, 'sample');
  }
});

test('explicit provider never silently changes when disabled or missing', () => {
  const settings = { geminiApiKey: 'a', claudeApiKey: 'b', codexApiKey: 'c' };
  assert.equal(resolveVoiceProvider(settings).id, 'gemini');
  settings.bedoVoiceProvider = 'claude';
  assert.equal(resolveVoiceProvider(settings).key, 'b');
  assert.equal(resolveBedoStatusLabel({}, settings), 'Claude');
  settings.claudeEnabled = false;
  assert.equal(resolveVoiceProvider(settings).ready, false);
  assert.equal(resolveVoiceProvider({ bedoVoiceProvider: 'openai', geminiApiKey: 'x' }).ready, false);
});

test('voice setup handles environment keys and shows the correct connection status', () => {
  assert.equal(resolveVoiceProvider({}, { OPENAI_API_KEY: 'a' }).id, 'openai');
  assert.equal(resolveVoiceProvider({ codexEnabled: false }, { OPENAI_API_KEY: 'a' }).ready, false);
  assert.doesNotMatch(resolveBedoInitStage({ initStage: 'connecting', voiceProvider: 'claude' }).label, /Gemini/);
});
