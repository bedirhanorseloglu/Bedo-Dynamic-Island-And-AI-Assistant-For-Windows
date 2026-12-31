export function notificationPreview(settings, langCode) {
  const tr = langCode === 'tr';
  const hidden = settings.notifShowText === 'Hide';
  const seconds = Math.min(15, Math.max(3, Math.round(Number(settings.notifDurationSec) || 5)));
  return {
    seconds,
    muted: Boolean(settings.doNotDisturb || settings.windowsNotifications === false),
    message: {
      id: hidden ? 'private' : 'message',
      app: 'WhatsApp',
      sender: hidden ? 'WhatsApp' : 'Deniz',
      title: hidden ? 'WhatsApp' : 'Deniz',
      subtitle: hidden ? '' : tr ? 'Sahilde buluşalım mı?' : 'Meet me at the beach?',
    },
  };
}
