import React from 'react';
import { Check, Volume2 } from 'lucide-react';
import useVoiceSample from './useVoiceSample';

const voiceOptions = [
  { id: 'Charon', tr: 'Varsayılan • Derin', en: 'Default • Deep' },
  { id: 'Fenrir', tr: 'Net • Güçlü', en: 'Crisp • Strong' },
  { id: 'Puck', tr: 'Dinamik • Genç', en: 'Dynamic • Youthful' },
  { id: 'Aoede', tr: 'Yumuşak • Doğal', en: 'Soft • Natural' },
  { id: 'Kore', tr: 'Sıcak • Sakin', en: 'Warm • Calm' },
  { id: 'Zephyr', tr: 'Hafif • Akıcı', en: 'Light • Fluid' },
];

export default function VoiceChoices({ settings, updateSetting, langCode }) {
  const { handleSelectBedoVoice, previewingVoice, voicePreviewError } = useVoiceSample(updateSetting, langCode);
  return (
    <>
      <div className="vc-voices">
        {voiceOptions.map(voice => (
          <button key={voice.id} type="button" aria-pressed={(settings.bedoVoice || 'Charon') === voice.id}
            onClick={() => handleSelectBedoVoice(voice.id)}>
            <strong>{voice.id}</strong>
            {previewingVoice === voice.id ? <Volume2 size={15} /> : <Check size={15} />}
            <small>{voice[langCode] || voice.en}</small>
          </button>
        ))}
      </div>
      {voicePreviewError && <p role="alert">{voicePreviewError}</p>}
    </>
  );
}
