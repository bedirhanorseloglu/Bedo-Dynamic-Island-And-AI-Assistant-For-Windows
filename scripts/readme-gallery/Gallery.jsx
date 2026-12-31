import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import '../../src/base.css';
import '../../src/typography.css';
import '../../src/theme/light-shell-and-hud.css';
import '../../src/theme/light-island-tabs.css';
import { LanguageProvider } from '../../src/i18n';
import { RELEASES } from '../../src/releases/releasesData.mjs';
import { resolveRoboAppearance } from '../../src/roboAppearance.mjs';
import BedoLogoMark from '../../src/components/BedoLogoMark';
import WhatsNewVisualStage from '../../src/components/whats-new/WhatsNewVisualStage';
import IslandSample from '../../src/components/settings/IslandSample';
import GuardPreview from '../../src/components/focus-guard/GuardPreview';
import GamePreview from '../../src/components/settings/GamePreview';
import '../../src/components/settings/island-appearance.css';
import '../../src/components/settings/game-optimization.css';
import '../../src/components/focus-guard/guard-settings.css';
import './gallery.css';
import '../../src/components/whats-new/desktop-preview.css';

const demos = [
  { preset: 'island', title: { en: 'Meet Bedo', tr: 'Bedo ile tanış' } },
  { preset: 'pause', title: { en: 'Focus guard', tr: 'Odak koruması' } },
  { preset: 'play', title: { en: 'In-game controls', tr: 'Oyun içi kontroller' } },
];
const catalog = [...demos, ...RELEASES.flatMap(release => release.highlights)];
const download = 'https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest';

function Demo({ preset, langCode, settings }) {
  const [step, select] = useState(0);
  const tr = langCode === 'tr';
  if (preset === 'play') return (
    <div className="game-settings">
      <GamePreview settings={settings} langCode={langCode} scene={['desktop','game','brightness'][step]}
        select={id => select(['desktop','game','brightness'].indexOf(id))}/>
    </div>
  );
  if (preset === 'pause') return (
    <div className="guard-settings">
      <GuardPreview settings={settings} langCode={langCode} appLabel="YouTube" wait={5} leave={15}/>
    </div>
  );
  if (preset === 'island') return <>
    <IslandSample langCode={langCode} expanded={step === 2} numberFontIndex={0}
      settings={{ ...settings, islandStyle: step === 1 ? 'Floating' : 'Attached',
        rightOfRobo: step === 1 ? 'Battery' : 'Nothing' }}/>
    <div className="wn-controls">
      {(tr ? ['Kapalı', 'Yüzen ada ve pil', 'Açık'] : ['At rest', 'Floating with battery', 'Expanded']).map((label, i) =>
        <button key={i} aria-pressed={step === i} onClick={() => select(i)}>{label}</button>)}
    </div>
  </>;
  return <WhatsNewVisualStage preset={preset} langCode={langCode} appearance={settings}/>;
}

export default function Gallery({ initialPreset, initialLang }) {
  const [preset, setPreset] = useState(initialPreset);
  const [lang, setLang] = useState(initialLang);
  const [light, setLight] = useState(false);
  const tr = lang === 'tr';
  const current = catalog.find(item => item.preset === preset) || demos[0];
  const settings = { ...resolveRoboAppearance(), theme: light ? 'light' : 'dark' };
  useEffect(() => {
    const sync = () => setPreset(location.hash.slice(1));
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = settings.theme;
    document.title = current.title[lang] + ' | Bedo';
  }, [lang, settings.theme, current]);
  return (
    <LanguageProvider language={lang}>
      <main className="gallery">
        <header>
          <BedoLogoMark appearance={settings} size={32}/><strong>Bedo</strong>
          <button onClick={() => {
            const next = tr ? 'en' : 'tr';
            if (location.protocol !== 'file:') history.replaceState(null, '', '?lang=' + next + location.hash);
            setLang(next);
          }}>{tr ? 'English' : 'Türkçe'}</button>
          <button aria-label={tr ? 'Temayı değiştir' : 'Change theme'} onClick={() => setLight(!light)}>
            {light ? <Moon size={16}/> : <Sun size={16}/>}
          </button>
        </header>
        <section className="gallery-content desktop-preview">
          <h1>{current.title[lang]}</h1>
          <Demo key={current.preset} preset={current.preset} settings={settings} langCode={lang}/>
          <p>{current.subtitle?.[lang] || (tr ? 'Örnek verilerle dene. Bilgisayarındaki ayarlar değişmez.' : 'Try it with sample data. Your PC settings stay the same.')}</p>
        </section>
        <nav aria-label={tr ? 'Önizlemeler' : 'Demos'}>
          {catalog.map(item => <a key={item.preset} href={'#' + item.preset}
            aria-current={item === current ? 'page' : undefined}
            onClick={() => requestAnimationFrame(() => window.scrollTo(0, 0))}>{item.title[lang]}</a>)}
        </nav>
        <footer><a href={download}>{tr ? 'Windows için indir' : 'Download for Windows'} →</a></footer>
      </main>
    </LanguageProvider>
  );
}
