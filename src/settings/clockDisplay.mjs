export function clockDisplay(now, locale, media) {
  const pad = value => String(value).padStart(2, '0');
  const title = media?.hasSession && media.isPlaying && media.title?.trim();
  return {
    time: pad(now.getHours()) + ':' + pad(now.getMinutes()),
    weekday: now.toLocaleDateString(locale, { weekday: 'long' }),
    date: now.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    title: title || '',
    cover: title && media.thumbnail || '',
  };
}
