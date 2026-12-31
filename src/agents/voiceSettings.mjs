export const voicePreferences = [
  { key: 'bedoEnableWake', tr: '“Bedo” deyince uyan', en: 'Wake on “Bedo”' },
  { key: 'bedoPauseMedia', tr: 'Konuşurken medyayı duraklat', en: 'Pause media during conversations' },
  { key: 'bedoAutoStart', tr: 'Açılışta uyku modunda başlat', en: 'Start in sleep mode at launch' },
];

export function initialVoicePanel({ ready }) {
  return ready ? null : 'keys';
}
