import React, { useState } from 'react';
import ThemeSelector from '../theme/ThemeSelector';
import { restingSlot } from '../../island/restingSlots.mjs';
import IslandSample from './IslandSample';
import { normalizeSeeThrough } from '../../theme/themeState.mjs';
import './island-appearance.css';

function Choices({ label, value, options, select }) {
  return (
    <div className="island-choices" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => select(key)}>
          {name}
        </button>
      ))}
    </div>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="settings-row">
      <div className="row-text-col">
        <strong>{label}</strong>
        {hint && <span>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export default function IslandAppearancePage({ settings, updateSetting, langCode, t, numberFontIndex }) {
  const [panel, setPanel] = useState('look');
  const [expanded, setExpanded] = useState(true);
  const l = (tr, en) => langCode === 'tr' ? tr : en;
  const transparency = normalizeSeeThrough(settings.islandSeeThrough);
  const percent = new Intl.NumberFormat(langCode, { style: 'percent' }).format(transparency / 100);
  const slots = [
    ['Nothing', l('Yok', 'None')], ['Time', l('Saat', 'Time')], ['Battery', l('Pil', 'Battery')],
    ['Date', l('Tarih', 'Date')], ['Unread', l('Okunmamış', 'Unread')],
  ];
  const choice = (key, label, options, fallback = options[0][0]) => (
    <Row label={label}>
      <Choices label={label} options={options} value={options === slots ? restingSlot(settings[key]) : settings[key] ?? fallback}
        select={value => {
          if (options === slots) setExpanded(false);
          if (key === 'clockFormat' && ![settings.leftOfRobo, settings.rightOfRobo].includes('Time')) {
            setExpanded(true);
          }
          updateSetting({ [key]: value });
        }}/>
    </Row>
  );
  const toggle = (key, label, hint, fallback = true) => {
    const on = settings[key] ?? fallback;
    return (
      <Row label={label} hint={hint}>
        <button type="button" role="switch" aria-checked={on} aria-label={label}
          className={`settings-switch ${on ? 'on' : ''}`}
          onClick={() => {
            if (key === 'roboEyesVisible') setExpanded(false);
            updateSetting({ [key]: !on });
          }}><i/></button>
      </Row>
    );
  };

  return (
    <div className="settings-page-body island-appearance">
      <section className="island-review">
        <div className="island-review-bar">
          <strong>{l('Önizleme', 'Preview')}</strong>
          <Choices label={l('Ada önizlemesi', 'Island preview')} value={expanded} select={setExpanded}
            options={[[false, l('Kapalı', 'Collapsed')], [true, l('Açık', 'Expanded')]]}/>
        </div>
        <div className={`island-window ${expanded ? 'is-open' : ''}`}>
          <IslandSample {...{ settings, expanded, langCode, numberFontIndex }}/>
        </div>
      </section>
      <Choices label={l('Ada ayarları', 'Island settings')} value={panel}
        options={[['look', l('Görünüm', 'Appearance')], ['idle', l('Bekleme', 'At rest')], ['actions', l('Davranış', 'Behavior')]]}
        select={next => {
          setPanel(next);
          if (next === 'idle') setExpanded(false);
        }}/>
      <section key={panel} className="settings-card island-options">
        {panel === 'look' && <>
          {choice('islandStyle', l('Konum', 'Position'), [
            ['Attached', l('Üst kenarda', 'Attached')], ['Floating', l('Yüzen', 'Floating')],
          ])}
          {choice('islandSize', l('Boyut', 'Size'), [
            ['Compact', l('Kompakt', 'Compact')], ['Normal', 'Normal'], ['Large', l('Büyük', 'Large')],
          ], 'Normal')}
          <Row label={l('Cam saydamlığı', 'Glass transparency')} hint={l('Ada ve Ayarlar için', 'For the Island and Settings')}>
            <div className="slider-with-val">
              <input type="range" min="0" max="100" aria-label={l('Cam saydamlığı', 'Glass transparency')}
                aria-valuetext={percent} value={transparency}
                onChange={e => updateSetting({ islandSeeThrough: e.target.valueAsNumber })}/>
              <span>{percent}</span>
            </div>
          </Row>
          <Row label={t('settings.general.themeTitle')}>
            <ThemeSelector theme={settings.theme} langCode={langCode} onChange={theme => updateSetting({ theme })}/>
          </Row>
          {toggle('islandMusicColour', l('Albüm rengi', 'Album color'),
            l('Müzik çalarken ada, rengini albüm kapağından alır.', 'Tint the Island with the album artwork during playback.'))}
        </>}
        {panel === 'idle' && <>
          {toggle('roboEyesVisible', l('Bedo’yu göster', 'Show Bedo'),
            l('Ada kapalıyken Bedo ortada görünür.', 'Keep Bedo centered when the Island is collapsed.'))}
          {choice('leftOfRobo', l('Sol gösterge', 'Left indicator'), slots)}
          {choice('rightOfRobo', l('Sağ gösterge', 'Right indicator'), slots)}
          {choice('clockFormat', l('Saat biçimi', 'Clock format'), [
            ['Automatic', l('Otomatik', 'Automatic')], ['12-hour · 6:30 PM', l('12 saat', '12-hour')],
            ['24-hour · 18:30', l('24 saat', '24-hour')],
          ])}
        </>}
        {panel === 'actions' && <>
          {choice('islandOpenMode', l('Adayı aç', 'Open the Island'), [
            ['On hover', l('Üzerine gelince', 'On hover')], ['On click', l('Tıklayınca', 'On click')],
          ])}
          {toggle('contextualPeekEnabled', t('settings.island.contextualPeek'), t('settings.island.contextualPeekDesc'))}
          {toggle('lyricsEnabled', l('Şarkı sözlerini göster', 'Show lyrics'))}
          {toggle('showAppsInDock', l('Dock’ta uygulamaları göster', 'Show apps in the Dock'),
            l('Sabitlenen uygulamaları adanın alt çubuğuna ekler.', 'Show pinned apps along the bottom of the Island.'))}
          {toggle('closeIslandOnAppOpen', l('Uygulama açılınca adayı kapat', 'Collapse after launching an app'),
            l('Yalnızca adadan açtığın uygulamalar için geçerli.', 'Only applies to apps launched from the Island.'), false)}
        </>}
      </section>
    </div>
  );
}
