import test from 'node:test';
import assert from 'node:assert/strict';
import { initialVoicePanel, voicePreferences } from '../src/agents/voiceSettings.mjs';
import { resolveVoiceProvider } from '../electron/voice-provider.mjs';

test('show setup if the preferred model is missing even when another is enabled', () => {
  const settings = { geminiApiKey: 'fixture', bedoVoiceProvider: 'claude' };
  assert.equal(initialVoicePanel(resolveVoiceProvider(settings)), 'keys');
  assert.equal(initialVoicePanel(resolveVoiceProvider({})), 'keys');
  assert.equal(initialVoicePanel(resolveVoiceProvider({ geminiApiKey: 'fixture' })), null);
  assert.equal(initialVoicePanel(resolveVoiceProvider({ codexApiKey: 'fixture' })), null);
});

test('voice toggles use the existing settings with both languages', () => {
  assert.deepEqual(voicePreferences.map(p => p.key), ['bedoEnableWake', 'bedoPauseMedia', 'bedoAutoStart']);
  assert.ok(voicePreferences.every(p => p.tr && p.en));
});
