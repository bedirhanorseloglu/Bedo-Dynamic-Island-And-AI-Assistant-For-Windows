import React from 'react';
import { MicOff, X } from 'lucide-react';
import BedoVoiceFace from './bedo/BedoVoiceFace';
import { BedoTopStateWave } from './bedo/BedoReadyStage';
import { isBedoInitialising, resolveBedoInitStage } from '../bedo/initStageState.mjs';

const STATE_META = {
  INITIALISING: { label: 'Hazırlanıyor', tone: 'listening' },
  LISTENING: { label: 'Dinliyor', tone: 'listening' },
  THINKING: { label: 'Düşünüyor', tone: 'thinking' },
  SPEAKING: { label: 'Konuşuyor', tone: 'speaking' },
  ERROR: { label: 'Hata', tone: 'error' },
};

export default function BedoIslandOverlay({
  status,
  micLevel = 0,
  roboMood,
  roboReaction,
  outfit = 'None',
  seasonalOutfits = false,
  countryCode = 'AUTO',
  blinkingEnabled = true,
  userTranscript,
  reply,
  thinkingHint = '',
  active = false,
  onOpenMain,
  onClose,
}) {
  const paused = Boolean(status?.paused);
  const muted = Boolean(status?.muted);
  const jarvisState = status?.jarvisState || 'LISTENING';
  const isInitialising = isBedoInitialising(status);
  const initStageInfo = isInitialising ? resolveBedoInitStage(status, 'tr') : null;
  const meta = paused
    ? { label: 'Uyku', tone: 'sleeping' }
    : isInitialising && initStageInfo
      ? { label: initStageInfo.label, tone: 'listening' }
      : STATE_META[jarvisState] || STATE_META.LISTENING;

  const voiceMode = !paused && isInitialising ? 'initialising' : meta.tone;
  const micLive = !muted && voiceMode === 'listening';

  const tooltip =
    jarvisState === 'SPEAKING' && reply
      ? reply
      : jarvisState === 'THINKING'
        ? thinkingHint || (userTranscript ? `Siz: ${userTranscript}` : 'Yanıt hazırlanıyor...')
        : userTranscript
          ? `Siz: ${userTranscript}`
          : reply || meta.label;

  return (
    <div
      className={`bedo-island-content is-inline-pill tone-${meta.tone}`}
      title={tooltip}
      style={{ cursor: 'pointer' }}
      onClick={(e) => {
        e.stopPropagation();
        onOpenMain?.();
      }}
    >
      <div className="bedo-inline-left">
        <span className="bedo-inline-lens">
          <BedoVoiceFace
            mode={voiceMode}
            micLive={micLive}
            mood={roboMood}
            reaction={roboReaction}
            micLevel={micLevel}
            showMouth={false}
            size="mini"
            trackCursor={false}
            outfit={outfit}
            seasonalOutfits={seasonalOutfits}
            countryCode={countryCode}
            blinkingEnabled={blinkingEnabled}
            active={active}
          />
        </span>
      </div>

      <div className="bedo-inline-center">
        <span className="bedo-inline-state-dot" aria-hidden="true" />
        <span className="bedo-inline-label">{meta.label}</span>
      </div>

      <div className="bedo-inline-right">
        {voiceMode === 'initialising' ? (
          <span className="bedo-wake-mini-spinner" aria-hidden="true" />
        ) : micLive || voiceMode === 'speaking' || voiceMode === 'thinking' ? (
          <BedoTopStateWave auraMode={voiceMode} isMicLive={micLive} micLevel={micLevel} documentVisible={active} />
        ) : (
          <MicOff size={11} style={{ opacity: 0.6 }} />
        )}
        <button
          type="button"
          className="bedo-inline-close"
          onClick={(e) => {
            e.stopPropagation();
            onClose?.();
          }}
          title="Uyku Moduna Al"
          aria-label="Kapat"
        >
          <X size={10} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
