import React from 'react';
import { PanelTop } from 'lucide-react';
import ThemeSelector from '../theme/ThemeSelector';
import { resolveIslandPreviewFill, resolveShellBgOpacity } from '../../theme/themeState.mjs';

export default function IslandAppearancePage({ settings, updateSetting, langCode, t }) {
          const optMap = {
            Compact: langCode === 'tr' ? 'Kompakt' : 'Compact',
            Normal: 'Normal',
            Large: langCode === 'tr' ? 'Büyük' : 'Large',
            Attached: langCode === 'tr' ? 'Yapışık' : 'Attached',
            Floating: langCode === 'tr' ? 'Yüzen' : 'Floating',
            'On hover': langCode === 'tr' ? 'Üzerine gelince' : 'On hover',
            'On click': langCode === 'tr' ? 'Tıklayınca' : 'On click',
            Nothing: langCode === 'tr' ? 'Hiçbiri' : 'Nothing',
            Time: langCode === 'tr' ? 'Saat' : 'Time',
            Battery: langCode === 'tr' ? 'Pil' : 'Battery',
            'Wi-Fi': 'Wi-Fi',
            Bluetooth: 'Bluetooth',
            Automatic: langCode === 'tr' ? 'Otomatik' : 'Automatic',
            '12-hour · 6:30 PM': langCode === 'tr' ? '12 saat · 6:30 PM' : '12-hour · 6:30 PM',
            '24-hour · 18:30': langCode === 'tr' ? '24 saat · 18:30' : '24-hour · 18:30',
          };
          const restingOptions = ['Nothing', 'Time', 'Battery', 'Wi-Fi', 'Bluetooth'];
          const previewOpacity = resolveShellBgOpacity(settings.theme, settings.islandSeeThrough ?? 4);
          const previewScale = settings.islandSize === 'Compact' ? 0.92 : settings.islandSize === 'Large' ? 1.06 : 1;
          const isFloating = settings.islandStyle === 'Floating';
          const renderPreviewSlot = (val) => {
            if (!val || val === 'Nothing') return null;
            if (val === 'Time') return <span className="island-lg-preview-slot">{settings.clockFormat === '12-hour · 6:30 PM' ? '10:12 PM' : '22:12'}</span>;
            if (val === 'Battery') return <span className="island-lg-preview-slot is-battery">84%</span>;
            if (val === 'Wi-Fi') return <span className="island-lg-preview-slot is-net">Wi-Fi</span>;
            if (val === 'Bluetooth') return <span className="island-lg-preview-slot is-net">BT</span>;
            return null;
          };

          return (
          <div className="settings-page-body narrow-body island-lg-page">
            <div className="island-lg-hero">
              <div className="island-lg-hero-glow" aria-hidden="true" />
              <div className="island-lg-hero-top">
                <div className="island-lg-hero-copy">
                  <span className="island-lg-eyebrow">
                    <PanelTop size={13} />
                    {langCode === 'tr' ? 'DİNAMİK ADA STÜDYOSU' : 'DYNAMIC ISLAND STUDIO'}
                  </span>
                  <h3>{langCode === 'tr' ? 'Ada Görünümü ve Davranışı' : 'Island Appearance & Behavior'}</h3>
                  <p>
                    {langCode === 'tr'
                      ? 'Boyut, saydamlık, bekleme göstergeleri ve dock davranışları adaya anlık olarak yansır.'
                      : 'Size, translucency, resting indicators, and dock behavior apply to the island in real time.'}
                  </p>
                </div>
                <div className="island-lg-status-pill">
                  <span>{optMap[settings.islandStyle || 'Attached']}</span>
                  <span className="island-lg-sep">·</span>
                  <span>{optMap[settings.islandSize || 'Normal']}</span>
                  <span className="island-lg-sep">·</span>
                  <span>{settings.islandSeeThrough ?? 4}%</span>
                </div>
              </div>

              <div className="island-lg-preview-stage">
                <div
                  className={`island-lg-preview-pill ${isFloating ? 'is-floating' : 'is-attached'}`}
                  style={{
                    background: resolveIslandPreviewFill(settings.theme, previewOpacity),
                    transform: `scale(${previewScale})`,
                  }}
                >
                  {renderPreviewSlot(settings.leftOfRobo)}
                  {settings.roboEyesVisible !== false ? (
                    <span className="island-lg-preview-eyes" aria-hidden="true">
                      <i style={{ background: settings.eyeColorHex || '#ffffff' }} />
                      <i style={{ background: settings.eyeColorHex || '#ffffff' }} />
                    </span>
                  ) : (
                    !renderPreviewSlot(settings.leftOfRobo) &&
                    !renderPreviewSlot(settings.rightOfRobo) && <span className="island-lg-preview-bar" />
                  )}
                  {renderPreviewSlot(settings.rightOfRobo)}
                </div>
              </div>
            </div>

            <span className="section-eyebrow">{langCode === 'tr' ? 'GÖRÜNÜM' : 'LOOK'}</span>
            <div className="settings-card ai-lg-card">
              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{t('settings.general.themeTitle')}</strong>
                  <span>{t('settings.general.themeDesc')}</span>
                </div>
                <ThemeSelector
                  theme={settings.theme}
                  langCode={langCode}
                  onChange={(nextTheme) => updateSetting({ theme: nextTheme })}
                />
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Boyut' : 'Size'}</strong>
                  <span>{langCode === 'tr' ? 'Adanın ölçeği ve kapladığı alan' : 'Overall scale of the island'}</span>
                </div>
                <div className="seg-btn-group">
                  {['Compact', 'Normal', 'Large'].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`seg-choice-btn ${settings.islandSize === sz ? 'active' : ''}`}
                      onClick={() => updateSetting({ islandSize: sz })}
                    >
                      {optMap[sz]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Stil' : 'Style'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Üst kenara yapışık çentik veya hemen altında yüzen kapsül'
                      : 'Attached to the top edge like a notch, or floating just below it'}
                  </span>
                </div>
                <div className="seg-btn-group">
                  {['Attached', 'Floating'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`seg-choice-btn ${settings.islandStyle === st ? 'active' : ''}`}
                      onClick={() => updateSetting({ islandStyle: st })}
                    >
                      {optMap[st]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Saydamlık' : 'See-through'}</strong>
                  <span>{langCode === 'tr' ? 'Ada ve ayarlar için Liquid Glass bulanıklığı ve arka plan koyuluğu' : 'Liquid Glass blur and background translucency for the island and settings'}</span>
                </div>
                <div className="slider-with-val">
                  <input
                    type="range"
                    min="0"
                    max="80"
                    value={settings.islandSeeThrough ?? 4}
                    onChange={(e) =>
                      updateSetting({ islandSeeThrough: parseInt(e.target.value, 10) })
                    }
                  />
                  <span>{settings.islandSeeThrough ?? 4}%</span>
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Müzik rengi' : 'Music colour'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Çalan albüm kapağının baskın rengini adaya yansıtır'
                      : 'Reflects the dominant colour of the playing album cover on the island'}
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.islandMusicColour ? 'on' : ''}`}
                  onClick={() => updateSetting({ islandMusicColour: !settings.islandMusicColour })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Açılma' : 'Open'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Fare üzerine geldiğinde mi yoksa yalnızca tıkladığında mı açılsın'
                      : 'Opens the island when your mouse moves over it, or only when you click it'}
                  </span>
                </div>
                <div className="seg-btn-group">
                  {['On hover', 'On click'].map((op) => (
                    <button
                      key={op}
                      type="button"
                      className={`seg-choice-btn ${settings.islandOpenMode === op ? 'active' : ''}`}
                      onClick={() => updateSetting({ islandOpenMode: op })}
                    >
                      {optMap[op]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <span className="section-eyebrow" style={{ marginTop: 20 }}>
              {langCode === 'tr' ? 'BEKLEME ADASI' : 'RESTING ISLAND'}
            </span>
            <div className="settings-card ai-lg-card">
              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Bedo’nun solu' : 'Left of Bedo'}</strong>
                  <span>{langCode === 'tr' ? 'Ada boştayken sol tarafta gösterilecek bilgi' : 'What it shows on the left when nothing is going on'}</span>
                </div>
                <div className="seg-btn-group">
                  {restingOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`seg-choice-btn ${settings.leftOfRobo === opt ? 'active' : ''}`}
                      onClick={() => updateSetting({ leftOfRobo: opt })}
                    >
                      {optMap[opt]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Bedo’nun gözleri' : "Bedo's eyes"}</strong>
                  <span>{langCode === 'tr' ? 'Bekleme adasının ortasında Bedo’nun gözlerini gösterir' : 'Shows Bedo’s eyes in the center of the resting island'}</span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.roboEyesVisible ? 'on' : ''}`}
                  onClick={() => updateSetting({ roboEyesVisible: !settings.roboEyesVisible })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Bedo’nun sağı' : 'Right of Bedo'}</strong>
                  <span>{langCode === 'tr' ? 'Ada boştayken sağ tarafta gösterilecek bilgi' : 'What it shows on the right when nothing is going on'}</span>
                </div>
                <div className="seg-btn-group">
                  {restingOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`seg-choice-btn ${settings.rightOfRobo === opt ? 'active' : ''}`}
                      onClick={() => updateSetting({ rightOfRobo: opt })}
                    >
                      {optMap[opt]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Saat' : 'Clock'}</strong>
                  <span>{langCode === 'tr' ? 'Adada ve Ana Sayfa’da saatin nasıl görüneceği' : 'How the time looks, in the island and on Home'}</span>
                </div>
                <div className="seg-btn-group">
                  {['Automatic', '12-hour · 6:30 PM', '24-hour · 18:30'].map((cf) => (
                    <button
                      key={cf}
                      type="button"
                      className={`seg-choice-btn ${settings.clockFormat === cf ? 'active' : ''}`}
                      onClick={() => updateSetting({ clockFormat: cf })}
                    >
                      {optMap[cf]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <span className="section-eyebrow" style={{ marginTop: 20 }}>
              {langCode === 'tr' ? 'ADA DAVRANIŞI VE İÇERİK' : 'ISLAND BEHAVIOR & CONTENT'}
            </span>
            <div className="settings-card ai-lg-card">
              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Şarkı sözleri' : 'Lyrics'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Çalan şarkının sözleri adada görünür. lrclib.net veya NetEase kaynaklı (yalnızca şarkı adı gönderilir)'
                      : "The line that is sung, in the island. From lrclib.net or NetEase (only the song's name goes there)"}
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.lyricsEnabled ? 'on' : ''}`}
                  onClick={() => updateSetting({ lyricsEnabled: !settings.lyricsEnabled })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Dock’ta uygulamaları göster' : 'Show apps in dock'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Genişletilmiş adanın alt çubuğunda sabitlenmiş uygulama kısayollarını gösterir'
                      : 'Displays pinned app shortcuts in the expanded island dock'}
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.showAppsInDock !== false ? 'on' : ''}`}
                  onClick={() => updateSetting({ showAppsInDock: settings.showAppsInDock === false })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Uygulama açılınca adayı kapat' : 'Close island on app open'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Adadan bir uygulama başlattığında adayı otomatik olarak küçültür'
                      : 'Automatically collapses the island after launching an app from it'}
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.closeIslandOnAppOpen ? 'on' : ''}`}
                  onClick={() => updateSetting({ closeIslandOnAppOpen: !settings.closeIslandOnAppOpen })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{t('settings.island.contextualPeek')}</strong>
                  <span>{t('settings.island.contextualPeekDesc')}</span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.contextualPeekEnabled !== false ? 'on' : ''}`}
                  onClick={() => updateSetting({ contextualPeekEnabled: settings.contextualPeekEnabled === false })}
                >
                  <i />
                </button>
              </div>
            </div>
          </div>
          );
}
