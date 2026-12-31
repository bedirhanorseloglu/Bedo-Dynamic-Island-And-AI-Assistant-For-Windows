export const voiceProviders = { gemini: 'Gemini', openai: 'GPT', claude: 'Claude' };

export function resolveVoiceProvider(settings = {}, env = {}) {
  const first = (...values) => values.find(value => typeof value === 'string' && value.trim())?.trim() || '';
  const keys = {
    gemini: settings.geminiEnabled !== false && first(settings.geminiApiKey, env.GEMINI_API_KEY),
    openai: settings.codexEnabled !== false && first(settings.codexApiKey, settings.openaiApiKey, env.OPENAI_API_KEY),
    claude: settings.claudeEnabled !== false && first(settings.claudeApiKey, settings.anthropicApiKey, env.ANTHROPIC_API_KEY),
  };
  const enabled = Object.keys(keys).filter(id => keys[id]);
  const preferred = settings.bedoVoiceProvider;
  // Never silently send speech to a different provider after an explicit choice.
  const id = Object.hasOwn(keys, preferred) ? preferred : enabled[0];
  return { id, enabled, ready: enabled.includes(id), key: keys[id] || '' };
}
