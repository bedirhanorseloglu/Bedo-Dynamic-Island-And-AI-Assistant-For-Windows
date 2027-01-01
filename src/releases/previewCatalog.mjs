// Each pair names a selectable state of the same production component in Turkish and English.
function scene(component, ...steps) {
  return { component, steps: steps.map(([tr, en]) => ({ tr, en })) };
}

export const previewCatalog = {
  'drop-receive': scene('ReceiveWhatsAppScene', ['Al', 'Receive'], ['Dosyayı seç', 'Select file'], ['DropShare’e ekle', 'Add to DropShare'], ['Dosyalarım', 'My files']),
  'drop-whatsapp': scene('DropWhatsAppScene', ['Dosya', 'File'], ['WhatsApp', 'WhatsApp'], ['Alıcı seç', 'Choose recipient'], ['Eki kontrol et', 'Review attachment']),
  'focus-tick': scene('FocusTickScene', ...['01:01', '01:00', '00:59', '00:58'].map(time => [time, time])),
  'preview-pin': scene('PreviewPinScene', ['Liste', 'List'], ['Ara', 'Search'], ['Sabitle', 'Pin']),
  'redesign': scene('RedesignScene', ['Ada', 'Island'], ['Genişlet', 'Expand']),
  'date-slot': scene('DateSlotScene', ['Ada', 'Island'], ['Tarih', 'Date']),
  'unread-slot': scene('UnreadSlotScene', ['Tarih', 'Date'], ['Okunmamış', 'Unread']),
  'game-profiles': scene('GameProfilesScene', ['Masaüstü', 'Desktop'], ['Oyun', 'Game'], ['Parlaklık', 'Brightness']),
  'apps-view': scene('AppsViewScene', ['Uygulamalar', 'Apps'], ['Ara', 'Search'], ['Sabitle', 'Pin']),
  'chat-return': scene('ChatReturnScene', ['Tümü', 'All'], ['Sesli', 'Voice']),
  'live-lyrics-tab-jump': scene('LiveLyricsTabJumpScene',
    ['Sözler', 'Lyrics'], ['Sonraki satır', 'Next line'], ['Kapağa dokun', 'Tap cover'], ['Diğer parça', 'Other track']),
  'control-center-clock-apps': scene('ControlCenterClockAppsScene',
    ['Ses', 'Volume'], ['Sesi aç', 'Turn up'], ['Saat', 'Clock'], ['Stil', 'Style'], ['Uygulamalar', 'Apps']),
  'notes-canvas-peek': scene('NotesCanvasPeekScene',
    ['Notlar', 'Notes'], ['Bildirimler', 'Notifications'], ['Yığını aç', 'Expand stack'], ['Peek', 'Peek']),
  'native-memory-efficiency': scene('NativeMemoryEfficiencyScene',
    ['Odak', 'Focus'], ['Müzik', 'Music'], ['Sayaç', 'Timer'], ['Adayı aç', 'Open island']),
  'operator-agent': scene('RealOperatorScene',
    ['Etkinlik', 'Event'], ['Katılımcılar', 'Guests'], ['Tamamla', 'Finish']),
  'contextual-peek': scene('RealContextualPeekScene',
    ['Döviz', 'Currency'], ['Altın', 'Gold'], ['Birim', 'Unit'], ['Renk', 'Color'], ['Bağlantı', 'Link']),
  'music-studio-layouts': scene('RealMusicStudioLayoutsScene', ['Müzik', 'Music'], ['Kadran', 'Dial']),
  'wardrobe-modes': scene('RealWardrobeModesScene', ['Odak', 'Focus'], ['Toplantı', 'Meeting'], ['Oyun', 'Game']),
  'liquid-glass-light': scene('RealLiquidGlassLightScene', ['Koyu', 'Dark'], ['Açık', 'Light']),
  'zero-fps-efficiency': scene('IdleScene', ['Uyanık', 'Awake'], ['Dinlenme', 'Rest']),
  'island-yield': scene('YieldScene', ['Ada', 'Island'], ['Üzerine gel', 'Hover'], ['Uzaklaş', 'Leave']),
  'island-only-banners': scene('RealIslandOnlyBannersScene', ['Ada', 'Island'], ['Bildirim al', 'Receive alert'],
    ['Yığını aç', 'Expand stack'], ['Birini kapat', 'Dismiss one'], ['Adaya dön', 'Return to island']),
  'chat-studio': scene('ChatScene', ['Sor', 'Ask'], ['Yanıtı gör', 'Show reply']),
  'ambient-hud': scene('HudScene', ['%25', '25%'], ['%75', '75%']),
  'game-turbo': scene('GameScene', ['Masaüstü', 'Desktop'], ['Oyuna gir', 'Enter game'], ['Geri dön', 'Return']),
  'agent-bridge': scene('AgentScene', ['Çalışıyor', 'Working'], ['Tamamlandı', 'Completed']),
};

export function getPreview(preset) {
  if (!Object.hasOwn(previewCatalog, preset)) throw new Error('Missing release preview: ' + preset);
  return previewCatalog[preset];
}

export function getPreviewSlides(releases, version) {
  const release = releases.find(item => item.version === version);
  if (!release?.highlights?.length) throw new Error('No release previews for ' + version);
  const seen = new Set();
  return release.highlights.map(item => {
    getPreview(item.preset);
    if (seen.has(item.preset)) throw new Error('Duplicate preview: ' + item.preset);
    seen.add(item.preset);
    return item;
  });
}
