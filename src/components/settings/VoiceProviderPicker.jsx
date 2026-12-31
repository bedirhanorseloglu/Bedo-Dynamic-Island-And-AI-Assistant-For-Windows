import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { voiceProviders } from '../../../electron/voice-provider.mjs';

export default function VoiceProviderPicker({ resolved, updateSetting, tr }) {
  const { id, enabled, ready } = resolved;
  const reduced = useReducedMotion();
  const title = tr ? 'Sesli sohbet modeli' : 'Voice chat model';
  return (
    <div className="vc-model">
      <div className="vc-row">
        <strong>{title}</strong>
        <div className="vc-segments" role="group" aria-label={title}>
          {Object.entries(voiceProviders).map(([value, label]) => (
            <button key={value} type="button" disabled={!enabled.includes(value)}
              aria-pressed={id === value && ready}
              title={!enabled.includes(value) ? (tr ? 'Bağlantı gerekli' : 'Connection required') : label}
              onClick={() => updateSetting({ bedoVoiceProvider: value })}>
              {id === value && ready && <motion.span className="vc-selection" layoutId="voice-provider"
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 430, damping: 34 }} />}
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <p>{!ready
        ? (tr ? 'Sesli sohbet için bir API anahtarı ekle ve bağlantıyı aç.' : 'Add an API key and enable the connection to start voice chat.')
        : (tr ? 'Modeli değiştirince sesli oturum yeniden başlar.' : 'Changing the model restarts the voice session.')}</p>
      {id === 'claude' && <p>{tr
        ? 'Whisper sesi bu bilgisayarda yazıya çevirir. Windows, Claude’un yanıtını okur. İlk kullanımda Whisper indirilebilir.'
        : 'Whisper transcribes speech locally. Windows reads Claude’s reply aloud. Whisper may download on first use.'}</p>}
    </div>
  );
}
