/**
 * Single source of truth for Bedo "What's New" release showcases.
 * Apple keynote / product-page voice: warm, crisp, human, zero semicolons,
 * and separate scannable `howTo` steps whenever a highlight covers multiple features.
 *
 * See previewCatalog.mjs for the supported visual presets.
 */
import { release110 } from './release110.mjs';
import { release111 } from './release111.mjs';
export const RELEASES = [
  release111,
  release110,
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
          tr: 'Şarkı sözleri ritme tam oturur, albüm kapağı akışkan geçer, çalan sekme tek dokunuş uzağındadır.',
          en: 'Lyrics move in step with the music, cover art flows effortlessly, and the playing tab is one tap away.',
        },
        howTo: {
          tr: [
            'Müzik çalarken Ada’da Müzik sekmesini açın, sözler şarkıyla birlikte aksın.',
            'Kapak görseline veya kaynak etiketine dokunarak doğrudan çalan tarayıcı sekmesine geçin.',
          ],
          en: [
            'Open the Music tab in the Island while a song plays to follow lyrics in real time.',
            'Tap the cover art or source badge to jump straight to the playing browser tab.',
          ],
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
          tr: 'Hızlı denetimler, kişiselleştirilebilir saat ve tüm uygulamalarınız artık tek çatı altında.',
          en: 'Quick controls, a customizable clock, and every app you use, brought together in one place.',
        },
        howTo: {
          tr: [
            'Üst çubuktaki Denetim Merkezi simgesiyle ses, parlaklık ve sistem araçlarına anında ulaşın.',
            'Ana Ekran’daki saate tıklayarak yazı tipini, boyutunu ve rengini kendinize göre ayarlayın.',
            'Alt çubuktaki + simgesiyle Tüm Uygulamalar menüsünü açıp aradığınız programı tek tıkla başlatın.',
          ],
          en: [
            'Tap Control Center in the top bar for instant access to volume, brightness, and system toggles.',
            'Click the Home clock to personalize its font, size, and color.',
            'Tap + in the dock to open All Apps and launch anything in one click.',
          ],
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
          tr: 'Düşünceleriniz için ferah bir not alanı, Bedo’nun altından süzülen bildirimler ve yenilenen Peek.',
          en: 'A calm canvas for your thoughts, layered alerts flowing from Bedo, and a sharper Peek.',
        },
        howTo: {
          tr: [
            'Alt çubuktan Notlar sekmesini açın, yazın, görsel veya dosya bırakıp yapay zekâ ile özetleyin.',
            'Gelen bildirimler Bedo’nun altından derinlikli yığın halinde açılır, tek dokunuşla genişler.',
            'Metin veya sayı seçtiğinizde yenilenen Peek kartı sonucu anında Ada’da gösterir.',
          ],
          en: [
            'Open Notes from the dock to write, drop images or files, and summarize with AI.',
            'Incoming notifications stack with depth right beneath Bedo and expand in one tap.',
            'Highlight text or values anywhere to see instant results on the redesigned Peek card.',
          ],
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
          tr: 'Göz yormayan kompakt odak çubuğu, yenilenen takvim ve arka planda çok daha hafif bir Bedo.',
          en: 'A distraction-free compact Focus bar, a calmer Calendar, and a remarkably lighter Bedo.',
        },
        howTo: {
          tr: [
            'Odak sekmesinde zamanlayıcıyı başlatıp Ada’yı kapatın, kalan süre kompakt çubukta sessizce aksın.',
            'Alt çubuktan Takvim sekmesine geçerek günün planını sade bir görünümde takip edin.',
            'Daha düşük bellek kullanımı hiçbir ayar gerektirmeden arka planda otomatik çalışır.',
          ],
          en: [
            'Start a Focus timer and collapse the Island to keep your countdown quietly visible.',
            'Open Calendar from the dock for a clean, effortless view of your day.',
            'Lower memory usage works automatically in the background with nothing to configure.',
          ],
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
          tr: 'Bedo Operator ve Akıllı Araştırma',
          en: 'Bedo Operator & Smart Research',
        },
        subtitle: {
          tr: 'Ekrandaki işleri sizinle birlikte adım adım yürüten Bedo ve anında kaynak bulan yeni hafıza.',
          en: 'Bedo works right alongside you on screen, backed by instant local and web knowledge.',
        },
        howTo: {
          tr: [
            'Ada’da Bedo sekmesini açıp yapmasını istediğiniz görevi yazın veya sesle söyleyin.',
            'Bedo adımları canlı olarak uygularken dilediğiniz anda araya girip yönlendirin.',
          ],
          en: [
            'Open the Bedo tab in the Island and type or speak what you want done.',
            'Steer Bedo mid-task anytime as it completes each step live on screen.',
          ],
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
          tr: 'Seçtiğiniz döviz, altın, birim, renk ve bağlantılar anında Ada’da belirir.',
          en: 'Currencies, gold, units, colors, and links appear in the Island the moment you highlight them.',
        },
        howTo: {
          tr: [
            'Herhangi bir uygulamada döviz (ör. $100), gram altın, birim, renk kodu veya bağlantı seçin.',
            'Çeviri ve önizleme kartı başka hiçbir şeye basmadan anında Ada’da açılır.',
            'Ada’ya sağ tıklayarak tek hamlede kenara gizleyebilir veya mini çubuğa geçebilirsiniz.',
          ],
          en: [
            'Highlight any currency (e.g. $100), unit, color code, or link in any app.',
            'The live conversion or preview card appears instantly in the Island.',
            'Right-click the Island anytime to tuck it away or switch to the mini bar.',
          ],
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
          tr: 'Ortam ışıklı Müzik, halka ışıklı Ayna, hassas Odak cetveli ve 4 farklı Ana Ekran düzeni.',
          en: 'Ambient-glow Music, Ring Light Mirror, a tactile Focus ruler, and four Home layouts.',
        },
        howTo: {
          tr: [
            'Alt çubuktan Müzik sekmesine geçip albüm kapağıyla uyumlanan ortam ışığını deneyimleyin.',
            'Ayna sekmesinde halka ışığını açarak toplantı öncesi tek tıkla kendinizi kontrol edin.',
            'Odak sekmesinde hassas cetveli sürükleyerek süreyi tam istediğiniz dakikaya ayarlayın.',
          ],
          en: [
            'Open Music from the dock to enjoy ambient lighting tuned to your album art.',
            'Switch to Mirror and toggle the ring light for a quick check before calls.',
            'Drag the precision ruler in Focus to dial in your exact session length.',
          ],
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
          tr: 'Yenilenen Gardırop, ülkenize özel bayram kıyafetleri ve anlık Odak, Toplantı, Oyun modları.',
          en: 'A redesigned Wardrobe with local holiday outfits, plus Focus, Meeting, and Game modes.',
        },
        howTo: {
          tr: [
            'Gardırop’tan Bedo’ya yeni kıyafetler deneyin veya ülkenize özel bayram görünümünü açın.',
            'Ada’nın üst çubuğundaki mod simgesinden tek dokunuşla Odak, Toplantı veya Oyun moduna geçin.',
          ],
          en: [
            'Try new outfits in Wardrobe or turn on automatic holiday styles for your country.',
            'Tap the mode button in the Island top bar to switch between Focus, Meeting, and Game.',
          ],
        },
        action: {
          type: 'navigate',
          tab: 'wardrobe',
          label: { tr: 'Gardırobu Aç', en: 'Open Wardrobe' },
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
          tr: 'Ayarlanabilir saydamlıkla hem Ada hem Ayarlar için berrak, ferah bir açık görünüm.',
          en: 'A crisp, translucent light look with adjustable opacity for both Island and Settings.',
        },
        howTo: {
          tr: [
            'Sol alttaki güneş/ay düğmesiyle Açık ve Koyu tema arasında anında geçiş yapın.',
            'Saydamlık düzeyini Ayarlar > Genel bölümünden çalışma ortamınıza göre ince ayarlayın.',
          ],
          en: [
            'Tap the sun or moon button at the bottom left to switch between Light and Dark themes.',
            'Fine-tune glass opacity anytime under Settings > General.',
          ],
        },
        action: {
          type: 'navigate',
          tab: 'general',
          label: { tr: 'Genel Ayarlar', en: 'General Settings' },
        },
      },
      {
        id: 'zero-fps-efficiency',
        preset: 'zero-fps-efficiency',
        title: {
          tr: 'Sıfır Tüketimli Boşta Verimlilik',
          en: 'Zero-Idle Efficiency',
        },
        subtitle: {
          tr: 'Siz dokunmadığınızda tamamen sessizleşen akıllı grafik yönetimiyle daha uzun pil ömrü.',
          en: 'Smart graphics efficiency that rests completely when idle for noticeably longer battery life.',
        },
        howTo: {
          tr: [
            'Hiçbir ayar gerektirmez. Bedo boştayken otomatik olarak uykuya geçer ve pilinizi korur.',
          ],
          en: [
            'Nothing to set up. Bedo automatically rests when idle to preserve your battery.',
          ],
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
          tr: 'Tarayıcı sekmelerine yaklaşırken Ada zarifçe kenara çekilir, tıklamalarınız kesintisiz geçer.',
          en: 'The Island glides aside as you reach for browser tabs so every click lands effortlessly.',
        },
        howTo: {
          tr: [
            'Tarayıcıda üst sekmelere doğru ilerlemeniz yeterli. Ada imlecinizi fark edip otomatik yol verir.',
          ],
          en: [
            'Simply move your cursor toward your browser tabs. The Island senses it and glides out of the way.',
          ],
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
          tr: 'Çift bildirim karmaşasına son. Tüm uyarılar yalnızca Ada’da sade biçimde görünür.',
          en: 'No more duplicate pop-ups. Every alert arrives cleanly in the Island alone.',
        },
        howTo: {
          tr: [
            'Bildirim Ayarları’ndan Windows bildirim başlıklarını gizlemeyi açın.',
            'Artık gelen tüm bildirimler yalnızca Ada’da zarifçe görünür.',
          ],
          en: [
            'Turn on hiding Windows banners in Notification Settings.',
            'From then on, all incoming alerts appear cleanly in the Island alone.',
          ],
        },
        action: {
          type: 'navigate',
          tab: 'notifications',
          label: { tr: 'Bildirim Ayarları', en: 'Notification Settings' },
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
          tr: 'Çoklu sohbet oturumları, canlı web araştırması ve sizi gerçekten tanıyan bir hafıza.',
          en: 'Multiple conversation threads, live web research, and memory that truly remembers you.',
        },
        howTo: {
          tr: [
            'Ada’da Bedo sekmesini açıp yeni bir sohbet başlatın veya eski konuşmalarınıza geri dönün.',
            'Paylaştığınız tercihler ve bilgiler sonraki sohbetlerde otomatik hatırlanır.',
          ],
          en: [
            'Open the Bedo tab in the Island to start a new thread or return to earlier chats.',
            'Preferences and details you share are remembered naturally across conversations.',
          ],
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
          tr: 'Kalan pil süresi tahmini ve çalan müziğin rengine bürünen zarif ses ve parlaklık çubuğu.',
          en: 'Remaining battery time at a glance and a volume bar tinted to the music you are playing.',
        },
        howTo: {
          tr: [
            'Klavyeden ses veya parlaklık tuşlarına basın, müziğinize uyumlu HUD anında belirsin.',
            'Ada’daki pil göstergesine bakarak kalan kullanım sürenizi anlık takip edin.',
          ],
          en: [
            'Press your volume or brightness keys to see the music-tinted HUD appear.',
            'Glance at the battery indicator in the Island to see your estimated time remaining.',
          ],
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
          tr: 'Tam ekranda oyuna sıfır müdahale, oyundan çıktığınızda Ada’ya anında dönüş.',
          en: 'Zero interruption in fullscreen games, and an instant return the moment you exit.',
        },
        howTo: {
          tr: [
            'Tam ekran bir oyun açtığınızda otomatik devreye girer.',
            'Hangi detayların gizleneceğini Oyun Optimizasyonu sayfasından dilediğiniz gibi seçin.',
          ],
          en: [
            'Activates automatically whenever you launch a fullscreen game.',
            'Choose what stays quiet or hidden in Game Optimization.',
          ],
        },
        action: {
          type: 'navigate',
          tab: 'gameopt',
          label: { tr: 'Oyun Optimizasyonu', en: 'Game Optimization' },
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
          tr: 'Claude, Codex ve Antigravity görevlerinin canlı akışı doğrudan Ada’da.',
          en: 'Follow live progress from Claude, Codex, and Antigravity right in the Island.',
        },
        howTo: {
          tr: [
            'Ajan Bağlantıları sayfasından kullandığınız yapay zekâ araçlarını bağlayın.',
            'Çalışan görevlerin ilerlemesini pencere değiştirmeden doğrudan Ada’dan izleyin.',
          ],
          en: [
            'Connect your coding tools from the Agent Connections page.',
            'Track running tasks directly in the Island without switching windows.',
          ],
        },
        action: {
          type: 'navigate',
          tab: 'connections',
          label: { tr: 'Ajan Bağlantıları', en: 'Agent Connections' },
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
