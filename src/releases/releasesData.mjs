/**
 * Single source of truth for Bedo "What's New" release showcases.
 * Keep copy ultra-concise (Apple style: 2-5 word title, 1 short sentence).
 *
 * Supported visual presets:
 * - 'live-lyrics-tab-jump'
 * - 'control-center-clock-apps'
 * - 'notes-canvas-peek'
 * - 'native-memory-efficiency'
 * - 'operator-agent'
 * - 'contextual-peek'
 * - 'music-studio-layouts'
 * - 'wardrobe-modes'
 * - 'liquid-glass-light'
 * - 'zero-fps-efficiency'
 * - 'island-yield'
 * - 'island-only-banners'
 * - 'chat-studio'
 * - 'ambient-hud'
 * - 'game-turbo'
 * - 'agent-bridge'
 */
export const RELEASES = [
  {
    version: '1.0.15',
    date: '2026-12-27',
    headline: { tr: 'Daha akıcı, daha zarif.', en: 'More fluid, more refined.' },
    highlights: [
      {
        id: 'live-lyrics-tab-jump',
        preset: 'live-lyrics-tab-jump',
        title: {
          tr: 'Canlı Şarkı Sözleri ve Anında Sekme',
          en: 'Live Lyrics & Instant Tab Jump',
        },
        subtitle: {
          tr: 'Müzikte eşzamanlı şarkı sözleri, pürüzsüz kapak geçişleri ve tek tıkla çalan tarayıcı sekmesine geçiş.',
          en: 'Time-synced lyrics, fluid cover transitions, and one-tap jumps straight to the playing browser tab.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'İncele', en: 'Explore' },
        },
      },
      {
        id: 'control-center-clock-apps',
        preset: 'control-center-clock-apps',
        title: {
          tr: 'Denetim Merkezi, Saat ve Uygulamalar',
          en: 'Control Center, Clock & All Apps',
        },
        subtitle: {
          tr: 'Yeni Denetim Merkezi, Windows ses/parlaklık pop-up gizleyici, saat özelleştirici ve Tüm Uygulamalar menüsü.',
          en: 'New Control Center, clean HUD without Windows pop-ups, Clock studio, and All Apps launcher.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'Ayarla', en: 'Configure' },
        },
      },
      {
        id: 'notes-canvas-peek',
        preset: 'notes-canvas-peek',
        title: {
          tr: 'Yeni Notlar, Bildirim Yığını ve Peek',
          en: 'Notes Canvas, Depth Stack & Peek',
        },
        subtitle: {
          tr: 'Yapay zekâ destekli Liquid Glass Notlar, Bedo’dan açılan derinlikli bildirim yığını ve yenilenen Peek kartları.',
          en: 'AI-powered Liquid Glass Notes, Bedo-origin depth notification stack, and redesigned Contextual Peek.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'Keşfet', en: 'Discover' },
        },
      },
      {
        id: 'native-memory-efficiency',
        preset: 'native-memory-efficiency',
        title: {
          tr: 'Kompakt Odak ve Daha Hafif Altyapı',
          en: 'Compact Focus & Lighter Engine',
        },
        subtitle: {
          tr: 'Yeni yerel izleyici, çok daha düşük bellek kullanımı, kompakt Odak çubuğu ve rafine takvim deneyimi.',
          en: 'New native engine, dramatically lower memory use, compact Focus bar, and refined Calendar.',
        },
        action: {
          type: 'navigate',
          tab: 'gameopt',
          label: { tr: 'Gör', en: 'View' },
        },
      },
    ],
  },
  {
    version: '1.0.14',
    date: '2026-12-22',
    headline: { tr: 'Daha akıllı, daha kişisel.', en: 'Smarter, more personal.' },
    highlights: [
      {
        id: 'operator-agent',
        preset: 'operator-agent',
        title: {
          tr: 'Bedo Operator ve Hibrit RAG',
          en: 'Bedo Operator & Hybrid RAG',
        },
        subtitle: {
          tr: 'Ekranda adımları canlı yürüten otonom masaüstü ajanı, anlık yönlendirme ve yeni nesil yerel + web RAG motoru.',
          en: 'Autonomous desktop agent with live screen cursor, mid-task steering, and next-gen local + web RAG.',
        },
        action: {
          type: 'navigate',
          tab: 'bedochat',
          label: { tr: 'Aç', en: 'Open' },
        },
      },
      {
        id: 'contextual-peek',
        preset: 'contextual-peek',
        title: {
          tr: 'Anlık Peek ve Akıllı Hareketler',
          en: 'Contextual Peek & Gestures',
        },
        subtitle: {
          tr: 'Seçilen döviz, altın, birim, renk, saat ve linkler anında Ada’da; sağ tıkla tek hamlede gizleme ve mini çubuk.',
          en: 'Instant Island cards for selected FX, gold, units, colors, time, and URLs — plus right-click tuck and mini-bar.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'Ayarla', en: 'Configure' },
        },
      },
      {
        id: 'music-studio-layouts',
        preset: 'music-studio-layouts',
        title: {
          tr: 'Yeni Müzik, Ayna, Odak ve Düzenler',
          en: 'Music, Mirror, Focus & Layouts',
        },
        subtitle: {
          tr: 'Ortam ışıklı Apple Music, halka ışıklı Mirror Studio, hassas Odak cetveli ve 4 farklı Ana Ekran düzeni.',
          en: 'Ambient-glow Apple Music, Ring Light Mirror Studio, tactile Focus ruler, and 4 Home Layouts.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'İncele', en: 'Explore' },
        },
      },
      {
        id: 'wardrobe-modes',
        preset: 'wardrobe-modes',
        title: {
          tr: 'Yeni Gardırop ve Akıllı Modlar',
          en: 'Wardrobe, Holidays & Smart Modes',
        },
        subtitle: {
          tr: '1:1 yeniden tasarlanan Gardırop, ülkenize özel bayram kıyafetleri, Odak/Toplantı/Oyun modları ve ekran uyumlu ölçekleme.',
          en: 'Redesigned 1:1 Wardrobe with country holiday outfits, Focus/Meeting/Game modes, and screen-aware Island scaling.',
        },
        action: {
          type: 'navigate',
          tab: 'wardrobe',
          label: { tr: 'Dene', en: 'Try it' },
        },
      },
    ],
  },
  {
    version: '1.0.13',
    date: '2026-12-02',
    headline: { tr: 'Daha aydınlık, daha hafif.', en: 'Lighter, calmer, effortless.' },
    highlights: [
      {
        id: 'liquid-glass-light',
        preset: 'liquid-glass-light',
        title: {
          tr: 'Liquid Glass Açık Tema',
          en: 'Liquid Glass Light Theme',
        },
        subtitle: {
          tr: 'Ayarlanabilir saydamlıkla hem Ada hem Ayarlar için berrak açık görünüm.',
          en: 'A translucent light look with adjustable opacity for Island and Settings.',
        },
        action: {
          type: 'navigate',
          tab: 'general',
          label: { tr: 'Dene', en: 'Try it' },
        },
      },
      {
        id: 'zero-fps-efficiency',
        preset: 'zero-fps-efficiency',
        title: {
          tr: '0-FPS Boşta Verimlilik',
          en: 'Zero-FPS Idle Efficiency',
        },
        subtitle: {
          tr: 'iGPU önceliği, uyuyan harici GPU ve sessiz arka planla daha uzun pil.',
          en: 'iGPU preference, sleeping dGPU, and zero idle redraws for longer battery.',
        },
        action: {
          type: 'navigate',
          tab: 'gameopt',
          label: { tr: 'İncele', en: 'View' },
        },
      },
      {
        id: 'island-yield',
        preset: 'island-yield',
        title: {
          tr: 'Sekmelere Akıllı Yol Verme',
          en: 'Smart Tab Yield',
        },
        subtitle: {
          tr: 'Tarayıcı sekmelerine yaklaşırken Ada zarifçe çekilir; tıklamalar kesintisiz geçer.',
          en: 'The Island yields as you reach for browser tabs, letting clicks pass straight through.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'Ayarla', en: 'Configure' },
        },
      },
    ],
  },
  {
    version: '1.0.12',
    date: '2026-11-26',
    headline: { tr: 'Daha sade, daha akıllı.', en: 'Cleaner, smarter, calmer.' },
    highlights: [
      {
        id: 'island-only-banners',
        preset: 'island-only-banners',
        title: {
          tr: 'Sadece Ada’da Bildirim',
          en: 'Island-Only Alerts',
        },
        subtitle: {
          tr: 'Windows bildirim başlıklarını tek dokunuşla gizleyin; çakışma olmasın.',
          en: 'Hide duplicate Windows notification banners in one tap.',
        },
        action: {
          type: 'navigate',
          tab: 'notifications',
          label: { tr: 'Ayarla', en: 'Configure' },
        },
      },
      {
        id: 'chat-studio',
        preset: 'chat-studio',
        title: {
          tr: 'Sohbet Stüdyosu ve Hafıza',
          en: 'Chat Studio & Memory',
        },
        subtitle: {
          tr: 'Çoklu oturum, canlı web araştırması ve sizi hatırlayan hafıza.',
          en: 'Multi-session threads, live web research, and lasting memory.',
        },
        action: {
          type: 'navigate',
          tab: 'bedochat',
          label: { tr: 'Aç', en: 'Open' },
        },
      },
      {
        id: 'ambient-hud',
        preset: 'ambient-hud',
        title: {
          tr: 'Canlı Pil Süresi ve Uyumlu HUD',
          en: 'Live Battery ETA & Ambient HUD',
        },
        subtitle: {
          tr: 'Kalan kullanım tahmini ve çalan müziğin rengine bürünen ses çubuğu.',
          en: 'Remaining battery estimate and music-tinted volume HUD.',
        },
        action: {
          type: 'navigate',
          tab: 'island',
          label: { tr: 'İncele', en: 'View' },
        },
      },
    ],
  },
  {
    version: '1.0.11',
    date: '2026-11-25',
    headline: { tr: 'Performans ve denge.', en: 'Performance and balance.' },
    highlights: [
      {
        id: 'game-turbo',
        preset: 'game-turbo',
        title: {
          tr: 'Akıllı Oyun Modu',
          en: 'Smart Game Mode',
        },
        subtitle: {
          tr: 'Tam ekranda sıfır FPS kaybı, çıkınca anında dönüş.',
          en: 'Zero FPS drop in fullscreen, instant restore on exit.',
        },
        action: {
          type: 'navigate',
          tab: 'gameopt',
          label: { tr: 'İncele', en: 'View' },
        },
      },
      {
        id: 'agent-bridge',
        preset: 'agent-bridge',
        title: {
          tr: 'Canlı Ajan Köprüsü',
          en: 'Live Agent Bridge',
        },
        subtitle: {
          tr: 'Claude, Codex ve Antigravity durumları doğrudan Ada’da.',
          en: 'Claude, Codex, and Antigravity status right in the Island.',
        },
        action: {
          type: 'navigate',
          tab: 'connections',
          label: { tr: 'Bağla', en: 'Connect' },
        },
      },
    ],
  },
];

export function getReleaseByVersion(version) {
  const normalized = String(version || '').trim().replace(/^v/i, '');
  if (!normalized) return null;
  return RELEASES.find((entry) => entry.version === normalized) || null;
}

export function getLatestRelease() {
  return RELEASES[0] || null;
}
