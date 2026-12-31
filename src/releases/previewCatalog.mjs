// Each pair names a selectable state of the same production component in Turkish and English.
function scene(component, ...steps) {
  return { component, steps: steps.map(([tr, en]) => ({ tr, en })) };
}

export const previewCatalog = {
  'light-clips': scene('LightClipsScene', ['Pano','Clipboard'], ['Kopyala','Copy']),
  'recent-jobs': scene('RecentJobsScene', ['Çalışıyor','Working'], ['Tamamlandı','Done']),
  'wa-summary': scene('WaSummaryScene', ['Sor', 'Ask'], ['Özet', 'Summary']),
  'wa-draft': scene('WaDraftScene', ['Sor', 'Ask'], ['Taslak', 'Draft']),
  'wa-self': scene('WaSelfScene', ['İste', 'Ask'], ['Not', 'Note']),
  'wa-groups': scene('WaGroupsScene', ['Kapalı', 'Off'], ['Açık', 'On']),
  'wa-private': scene('WaPrivateScene', ['Kapalı', 'Off'], ['Gizle', 'Hide']),
  'wa-compact': scene('WaCompactScene', ['Kapalı', 'Off'], ['Açık', 'On']),
  'wa-priority': scene('WaPriorityScene', ['Liste', 'List'], ['Ekle', 'Add']),
  'wa-muted': scene('WaMutedScene', ['Liste', 'List'], ['Sessize al', 'Mute']),
  'rest-slots': scene('RestSlotsScene', ['Ada', 'Island'], ['Pil', 'Battery']),
  'clock-style': scene('ClockStyleScene', ['Saat', 'Clock'], ['Stil', 'Style']),
  'focus-pause': scene('FocusPauseScene', ['Bekle', 'Pause'], ['Karar ver', 'Decide']),
  'game-hide': scene('GameHideScene', ['Masaüstü', 'Desktop'], ['Oyun', 'Game']),
  'alert-stack': scene('AlertStackScene', ['Bildirim', 'Alert'], ['Yığın', 'Stack']),
  'quick-volume': scene('QuickVolumeScene', ['Ses', 'Volume'], ['Yükselt', 'Turn up']),
  'apps-view': scene('AppsViewScene', ['Ada', 'Island'], ['Uygulamalar', 'Apps']),
  'chat-return': scene('ChatReturnScene', ['Soru', 'Question'], ['Yanıt', 'Answer']),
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
