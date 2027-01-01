# Bedo Windows uyumluluk incelemesi

İnceleme 1.1.1 sonrasındaki yerel geliştirme kodunu kapsıyor. Siteden indirilen 1.1.1 kurulum dosyası değişmedi.

## Bulgular ve düzeltmeler

| Alan | Bulgu | Uygulanan değişiklik |
| --- | --- | --- |
| Kurulum | Yerel 1.1.1 paketinde Windows yardımcıları yalnızca ASAR içindeydi. | Depodaki sonraki paketleme düzeltmesiyle 23 dosyanın diske çıktığı ve kaynakla eşleştiği doğrulandı. [Electron ASAR sınırları](https://www.electronjs.org/docs/latest/tutorial/asar-archives) |
| Drop | Yeni iki düğmeli görünüm 1.1.1 kaynak sürümü 228aa37 sonrasındaki 76aa340 değişikliğinde geldi. | Geliştirme sürümünde mevcut. 1.1.1 yardımcısını onarmak arayüzü güncellemez. |
| Spotify | Ana sayfa kısayolu tarayıcıya gidiyordu. | Uygulama protokolü, yerel kurulum, açık pencere ve Store kaydı kontrol ediliyor. Parça ve liste bağlantıları korunuyor. |
| Medya | Hata yanıtı boş oturum sayılabiliyor, gecikmiş bir okuma hızlı kontrolü iptal edebiliyordu. | Durum okumasında yedek sorgu ve kademeli tekrar var. Yenilemede bağlantı sıfırlanıyor. PowerShell yeniden alınan oturum yöneticisini sonraki sorgular için saklıyor. |
| Windows bildirimleri | İzin yokken veya izleyici durunca Windows afişleri gizli kalabiliyordu. | İlk başarılı okumadan sonra gizleme başlıyor. Erişim kaybında, 30 saniye boyunca durum sinyali gelmediğinde ve normal çıkışta kayıtlı tercihler geri yükleniyor. İzin kullanıcıya ait. [Microsoft bildirim dinleyicisi](https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/notification-listener) |
| Ses | Ses çıkışı hazır olmadan tuşlar yakalanabiliyor ve başlangıç değeri yüzde 50 varsayılabiliyordu. | İlk başarılı okumaya kadar tuşlar Windows'ta kalıyor. Çıkış kaybolduğunda yakalama kapatılıyor. Ses veya mikrofon yokken sorgu sıklığı düşürülüyor. |
| Pil | Masaüstünde hatalı pil göstergesi ve bazı dizüstülerde atlanan düşük pil uyarısı vardı. | Windows açıkça pil olmadığını bildirdiğinde gösterge ve düzenli süre sorguları kapanıyor. Bilinmeyen durum ayrı tutuluyor. Yüzde 20 eşiğinin aşağı geçilmesi algılanıyor. [Microsoft pil durumları](https://learn.microsoft.com/en-us/dotnet/api/system.windows.forms.batterychargestatus) |
| Ekranlar | Sabit pencere konumu ve alt boyut sınırları ekran değişiminde sorun çıkarabiliyordu. | Ana ekranın koordinatları, kullanılabilir alan ve yeni ölçek dikkate alınıyor. Ayarlar penceresi mevcut ekranında tutuluyor. [Electron ekran olayları](https://www.electronjs.org/docs/latest/api/screen) |
| İsteğe bağlı donanım | G-Helper bulunmasa da zamanlanmış görev sorgulanıyordu. | Kurulu olmayan sistemlerde açılış ve periyodik görev sorguları atlanıyor. |

## Doğrulama

- Yerel Windows oturumunda üretim arayüzü derlendi. 798 Node testi geçti. İlk kısıtlı çalıştırmada GPU, Python ve dizin erişim hataları görüldüğü için testler gerçek oturumda tekrarlandı.
- Electron Builder ile boşluk ve Türkçe karakter içeren ayrı bir deneme dizininde ASAR oluşturuldu. 23 yardımcı dosya tek tek karşılaştırıldı. Bu deneme tam NSIS yükleyicisi değildir.
- Paket dizininden çalışan C# ve PowerShell izleyicilerinin ikisi de bildirim okuyabildiğini bildirdi. Her biri yenileme öncesi ve sonrasında medya durumuna yanıt verdi.
- Ses çıkarmayan geçici bir [Windows medya oturumu](https://learn.microsoft.com/en-us/windows/uwp/audio-video-camera/system-media-transport-controls) ile iki izleyicide de boş, oynuyor ve duraklatıldı durumları ve üç değişiklik sinyali görüldü. Bu, gerçek YouTube veya Spotify istemcisiyle uçtan uca deneme değildir.
- Ekran yerleşimi, pil eşiği, izin kaybı, yanıt vermeyen izleyici ve çıkış davranışı otomatik senaryolarla sınandı. Yerel cihazın pil sorgusu WMI üzerinden şarj sınırına ulaşıldığını bildirdi.

## Farklı donanımda kalan doğrulamalar

| Ortam | Deneme | Beklenen sonuç |
| --- | --- | --- |
| Temiz Windows 10 ve 11 x64 kullanıcı profilleri | Geliştirici araçları ve G-Helper olmadan yükle, yeniden başlat | Yardımcı çalışır. Yeni profil iki gizleme tercihi açık başlar. Eski profil kendi tercihlerini korur. |
| Pilsiz masaüstü | Pil, mikrofon ve ses çıkışı yokken başlat, USB ses aygıtını tak ve çıkar | Hayali pil seviyesi görünmez. Ses aygıtı gelince denetim başlar. Çıkarılınca tuşlar Windows'a geri döner. |
| Dizüstü ve bağlantı istasyonu | Uyku, kapak açma, harici monitör çıkarma, ana ekran değiştirme, yüzde 100–200 ölçek değişimi | Ada ana ekranın üst ortasında kalır. Ayarlar erişilebilir olur. Medya yeniden algılanır. |
| Spotify ve tarayıcılar | Store ve klasik Spotify, Chrome, Edge ve Firefox ile YouTube, iki eşzamanlı oturum | Ana kısayol masaüstü uygulamasını açar. Windows'a bildirilen oynatma ve duraklatma durumları adaya yansır. |
| Bildirim erişimi | İzni kapat ve aç, normal çıkış yap, eski afiş tercihlerini karşılaştır | Okuma yokken Bedo afişleri gizlemez. Kullanıcının önceden kapattığı afişler kapalı kalır. |
| Harici ekran | Dahili panel ve farklı marka harici ekranla parlaklık tuşlarını dene | WMI olayını sağlayan panellerde gösterge güncellenir. Harici ekranın kendi donanım menüsünü gizleme veya her ekranda parlaklık kontrolü garantisi yoktur. |

Zorla işlem sonlandırıldığında normal çıkış adımları çalışmayabilir. Windows ayarlarını geri yükleme işlemi kayıtlı yedek ve kullanıcı hesabının yazma izinlerine bağlıdır. Tarayıcı Windows'a medya oturumu sağlamıyorsa bu izleyiciler oynatmayı göremez.
