// The tab IDs match DockTabs so the tour can navigate without opening a live app.
const tabs = [
  ['home', 'Ana ekrandan başla', 'Start on the home screen',
    'Saate tıklayıp yazı tipini, rengini ve boyutunu değiştir. Şimdi aşağıdaki simgelerden birini seçerek ilgili özelliği keşfet.',
    'Click the clock to change its font, color and size. Try the icons below to explore the other tabs.'],
  ['music', 'Müziğin elinin altında', 'Control your music',
    'Bir şarkı açıp buradan duraklat veya sıradaki parçaya geç. Müzik çalarken adaya sağ tıklarsan yalnızca ilerleme çubuğu kalır. Tekrar sağ tıklayarak geri dön.',
    'Play a song, then pause it or skip tracks here. Right-click the Island during playback to keep just the progress bar. Right-click again to restore it.'],
  ['drop', 'Telefonuna dosya gönder', 'Send a file to your phone',
    'Drop’a bir dosya sürükle veya Ekle’yi seç. Telefonunla QR kodunu tara ve açılan sayfadan dosyayı indir.',
    'Drag a file into Drop or select Add. Scan the QR code with your phone and download the file from the page that opens.'],
  ['robo', 'Bedo ile konuş', 'Talk to Bedo',
    'Bedo sekmesinde bir soru yaz. Sesle konuşmak için Ayarlar’dan sesli asistanı kur. Önceki konuşmalarına Sohbet Geçmişi’nden dönebilirsin.',
    'Type a question in the Bedo tab. Set up the voice assistant in Settings to talk out loud. Reopen past conversations in Chat History.'],
  ['timer', 'Odaklanmak için süre seç', 'Set a focus timer',
    'Odak sekmesinde cetveli kaydırıp süreyi seç ve Başlat’a bas. Adayı küçülttüğünde kalan süreyi üstte görmeye devam edersin.',
    'Slide the ruler in Focus to choose a duration and press Start. The time remaining stays visible when the Island closes.'],
  ['sleep', 'Çalışma şeklini seç', 'Choose a mode',
    'Modlar’dan Odak, Toplantı veya Oyun’u seç. Örneğin toplantı sırasında bildirimleri susturabilirsin. İşin bitince Normal’e dön.',
    'Choose Focus, Meeting or Gaming in Modes. For example, silence notifications during meetings. Return to Normal when you finish.'],
  ['notes', 'Aklındakini not al', 'Capture a thought',
    'Not sekmesindeki artı düğmesiyle yeni bir not aç. Dosya ekleyebilir, daha sonra listeden aynı nota dönebilirsin.',
    'Select the plus button in Notes to start a note. Attach a file or open the list to return to a previous note.'],
  ['cal', 'Gününü planla', 'Plan your day',
    'Ajanda’da bir gün seç ve Etkinlik ekle’ye bas. Başlangıç saatini ve süreyi belirle. Önceden haber almak için bir uyarı seç.',
    'Choose a day in Agenda and select Add event. Set the start time and duration, then choose a reminder to get an early alert.'],
  ['perf', 'Bilgisayarına göz at', 'Check performance',
    'Performans sekmesinde işlemci, bellek ve ekran kartı kullanımını izle. Ayrıntıları görmek için ilgili göstergeye tıklayıp Görev Yöneticisi’ni aç.',
    'Check CPU, memory and GPU usage in Performance. Click a reading to open Task Manager for more detail.'],
];

export function tourSteps(settings = {}, langCode = 'tr') {
  const tr = langCode === 'tr';
  const click = settings.islandOpenMode === 'On click';
  const keys = settings.globalShortcutsEnabled !== false;
  const first = String(settings.userName || '').trim().split(/\s+/)[0];
  const name = first && first.length <= 18 ? ', ' + first : '';
  return [
    {
      id: 'intro',
      title: (tr ? 'Adaya hoş geldin' : 'Welcome to the Island') + name,
      text: tr
        ? (click ? 'Adayı açmak için ekranın üstündeki Bedo’ya tıkla. Müzik, notlar ve takvim gibi araçlara alttaki simgelerden ulaş.' : 'İmleci ekranın üstündeki Bedo’ya getir. Açılan adanın altındaki simgelerden bir araç seç. İmleci uzaklaştırınca ada küçülür.')
        : (click ? 'Click Bedo at the top of your screen to open the Island.' : 'Hover over Bedo at the top of your screen. The Island opens and folds away when you move away.'),
    },
    {
      id: 'signals',
      title: tr ? 'Gözlerim ne anlatıyor?' : 'What do my eyes tell you?',
      text: tr ? 'Aşağıdan bir durum seç. Bedo’nun gözlerinin nasıl değiştiğine bak.' : 'Select a status below and watch how Bedo’s eyes change.',
    },
    ...tabs.map(([id, titleTr, titleEn, textTr, textEn]) => ({
      id, tab: id, title: tr ? titleTr : titleEn, text: tr ? textTr : textEn,
    })),
    {
      id: 'alerts',
      title: tr ? 'Kaçırdığın bildirimlere dön' : 'Catch up on notifications',
      text: tr ? 'Ana ekranda sağ üstteki zile tıkla. Bir bildirime tıklayarak açabilir veya çöp kutusuyla listeden kaldırabilirsin.' : 'Click the bell at the top right of Home. Select a notification to open it or use the trash button to remove it.',
    },
    {
      id: 'keys', keys,
      title: tr ? 'Klavyeden hızlı erişim' : 'Keyboard shortcuts',
      text: keys
        ? (tr ? 'Bir işlem seç ve tuşlarını öğren. Tüm kısayolları Ayarlar → Genel’de bulabilirsin.' : 'Choose an action to see its keys. Find all shortcuts in Settings → General.')
        : (tr ? 'Kısayolların kapalı. İstersen Ayarlar → Genel → Klavye kısayolları bölümünden açabilirsin.' : 'Shortcuts are off. Turn them on in Settings → General → Keyboard shortcuts.'),
    },
    {
      id: 'finish',
      title: tr ? 'Ada artık senin' : 'Make the Island yours',
      text: tr ? 'Ayarlar’da Ada bölümünden görünümü, Genel bölümünden cam saydamlığını seç. Bedo’nun renklerini ve kıyafetini Gardırop’ta değiştirebilirsin.' : 'In Settings, choose the Island style, adjust transparency in General and visit Wardrobe to customize Bedo’s colors and outfit.',
    },
  ];
}
