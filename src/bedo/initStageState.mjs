/**
 * Pure domain helpers for Bedo's wake-up, ready-stage, and layout lifecycle.
 * Maps real backend `initStage` events and mic/provider state into user-facing
 * copy and spatial layout decisions without any DOM/React dependency.
 */

export const BEDO_INIT_STAGES = Object.freeze([
  'loading_core',
  'loading_memory',
  'connecting',
]);

const STAGE_COPY = {
  tr: {
    starting: 'Hazırlanıyor',
    loading_core: 'Ses motoru açılıyor',
    loading_memory: 'Hafıza hazırlanıyor',
    connecting: 'Gemini’ye bağlanıyor',
    retrying: 'Yeniden bağlanıyor',
  },
  en: {
    starting: 'Initialising',
    loading_core: 'Starting voice engine',
    loading_memory: 'Preparing memory',
    connecting: 'Connecting to Gemini',
    retrying: 'Reconnecting',
  },
};

const STATE_COPY = {
  tr: {
    INITIALISING: 'Hazırlanıyor',
    LISTENING: 'Dinliyor',
    READY_TEXT: 'Yazmaya hazır',
    THINKING: 'Düşünüyor',
    SPEAKING: 'Konuşuyor',
    ERROR: 'Bağlantı Hatası',
    SLEEP: 'Uyku Modu',
    OFFLINE: 'Çevrimdışı',
    VOICE_ERROR: 'Ses Bağlantı Hatası',
    BOOTSTRAPPING: 'Metin Hazır · Ses kuruluyor',
  },
  en: {
    INITIALISING: 'Initialising',
    LISTENING: 'Listening',
    READY_TEXT: 'Ready to type',
    THINKING: 'Thinking',
    SPEAKING: 'Speaking',
    ERROR: 'Connection Error',
    SLEEP: 'Sleep Mode',
    OFFLINE: 'Offline',
    VOICE_ERROR: 'Voice Connection Error',
    BOOTSTRAPPING: 'Text Ready · Setting up voice',
  },
};

export function isBedoInitialising(status) {
  if (!status || !status.running || status.paused) return false;
  const state = status.jarvisState || 'INITIALISING';
  return state === 'INITIALISING';
}

export function resolveBedoInitStage(status, langCode = 'tr') {
  const dict = STAGE_COPY[langCode === 'tr' ? 'tr' : 'en'];
  const rawStage = typeof status?.initStage === 'string'
    ? status.initStage.trim().toLowerCase()
    : '';
  const attempt = Number.isFinite(Number(status?.initAttempt)) ? Math.max(0, Number(status.initAttempt)) : 0;
  const maxAttempts = Number.isFinite(Number(status?.initMaxAttempts)) ? Math.max(0, Number(status.initMaxAttempts)) : 0;

  if (rawStage === 'retrying') {
    const suffix = attempt > 0 && maxAttempts > 0 ? ` (${attempt}/${maxAttempts})` : '';
    return {
      stage: 'retrying',
      stepIndex: 2,
      totalSteps: BEDO_INIT_STAGES.length,
      attempt,
      maxAttempts,
      isRetrying: true,
      label: `${dict.retrying}${suffix}`,
    };
  }

  const idx = BEDO_INIT_STAGES.indexOf(rawStage);
  if (idx !== -1) {
    return {
      stage: rawStage,
      stepIndex: idx,
      totalSteps: BEDO_INIT_STAGES.length,
      attempt: 0,
      maxAttempts: 0,
      isRetrying: false,
      label: rawStage === 'connecting' && ['openai', 'claude'].includes(status.voiceProvider)
        ? (langCode === 'tr' ? 'Sesli sohbet hazırlanıyor' : 'Preparing voice chat')
        : dict[rawStage],
    };
  }

  return {
    stage: 'starting',
    stepIndex: 0,
    totalSteps: BEDO_INIT_STAGES.length,
    attempt: 0,
    maxAttempts: 0,
    isRetrying: false,
    label: dict.starting,
  };
}

/**
 * Resolves honest user-facing status copy.
 * Prevents showing "Dinliyor" / "Listening" when the microphone is muted.
 */
export function resolveBedoStatusLabel({
  running = false,
  paused = false,
  jarvisState = 'INITIALISING',
  effectiveMicMuted = false,
  activeProvider = null,
  isTextOnlyMode = false,
  isBootstrappingVoice = false,
  lastError = null,
  langCode = 'tr',
} = {}) {
  const dict = STATE_COPY[langCode === 'tr' ? 'tr' : 'en'];
  if (!running) {
    if (isBootstrappingVoice) return dict.BOOTSTRAPPING;
    if (lastError) return dict.VOICE_ERROR;
    if (activeProvider === 'gemini') return 'Gemini';
    if (activeProvider === 'openai') return 'GPT';
    if (activeProvider === 'claude') return 'Claude';
    return dict.OFFLINE;
  }
  if (paused) return dict.SLEEP;
  if (jarvisState === 'LISTENING' && effectiveMicMuted) return dict.READY_TEXT;
  return dict[jarvisState] || jarvisState;
}

// Keep the stage stable while composing an unsent message.
export function shouldKeepOrbCentered({ hasContent = false } = {}) {
  return !hasContent;
}
