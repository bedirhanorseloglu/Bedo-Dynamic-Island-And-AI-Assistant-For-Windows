import { useEffect } from 'react';
import { notificationRequest } from './assistant.mjs';

export function useWhatsAppVoice(history, settings, lang, mode) {
  useEffect(() => window.twocode?.onBedoEvent?.(event => {
    if (event?.type !== 'whatsapp_query') return;
    const result = notificationRequest(event, history, settings, lang === 'tr', mode, true);
    window.twocode.whatsappResult({token: event.token, result});
  }), [history, settings, lang, mode]);
}
