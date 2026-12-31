import { useEffect, useRef, useState } from 'react';

const pcmBase64ToPlayableUrl = (base64Data, mimeType = '') => {
  const bin = atob(base64Data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  if (/audio\/(wav|mp3|mpeg|ogg|webm)/i.test(mimeType)) {
    return URL.createObjectURL(new Blob([bytes], { type: mimeType.split(';')[0] }));
  }
  const rateMatch = /rate=(\d+)/i.exec(mimeType);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  const buffer = new ArrayBuffer(44 + bytes.length);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + bytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, bytes.length, true);
  new Uint8Array(buffer, 44).set(bytes);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
};

export default function useVoiceSample(updateSetting, langCode) {
  const request = useRef(0);
  const voiceAudioRef = useRef(null);
  const voicePreviewCacheRef = useRef(new Map());
  const [previewingVoice, setPreviewingVoice] = useState('');
  const [voicePreviewError, setVoicePreviewError] = useState('');

  useEffect(() => {
    const cache = voicePreviewCacheRef.current;
    return () => {
      request.current++;
      voiceAudioRef.current?.pause();
      cache.forEach(url => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  const handleSelectBedoVoice = async (voiceId) => {
    const token = ++request.current;
    updateSetting({ bedoVoice: voiceId });
    setVoicePreviewError('');
    if (voiceAudioRef.current) {
      try {
        voiceAudioRef.current.pause();
        voiceAudioRef.current.currentTime = 0;
      } catch {}
      voiceAudioRef.current = null;
    }
    setPreviewingVoice(voiceId);
    const cacheKey = `${voiceId}:${langCode}`;
    try {
      let audioUrl = voicePreviewCacheRef.current.get(cacheKey);
      if (!audioUrl) {
        const sampleText = langCode === 'tr'
          ? 'Merhaba, ben Bedo. Senin için buradayım, nasıl yardımcı olabilirim?'
          : "Hello, I'm Bedo. I'm right here for you, how can I help?";
        const res = await window.twocode?.bedoPreviewVoice?.({
          voice: voiceId,
          text: sampleText,
        });
        if (request.current !== token) return;
        if (!res?.ok || !res?.data) {
          setVoicePreviewError(res?.error || (langCode === 'tr' ? 'Ses önizlemesi çalınamadı.' : 'Could not play voice preview.'));
          setPreviewingVoice('');
          return;
        }
        audioUrl = pcmBase64ToPlayableUrl(res.data, res.mimeType);
        voicePreviewCacheRef.current.set(cacheKey, audioUrl);
      }
      const audio = new Audio(audioUrl);
      voiceAudioRef.current = audio;
      audio.onended = () => {
        if (request.current === token) setPreviewingVoice((curr) => (curr === voiceId ? '' : curr));
      };
      audio.onerror = () => {
        if (request.current === token) setPreviewingVoice((curr) => (curr === voiceId ? '' : curr));
      };
      await audio.play();
    } catch (err) {
      if (request.current !== token) return;
      setVoicePreviewError(err?.message || (langCode === 'tr' ? 'Ses oynatılamadı.' : 'Audio playback failed.'));
      setPreviewingVoice('');
    }
  };

  return { handleSelectBedoVoice, previewingVoice, voicePreviewError };
}
