import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Moon, Sun } from 'lucide-react';
import '../../base.css';
import '../../typography.css';
import '../../theme/light-shell-and-hud.css';
import '../../theme/light-island-tabs.css';
import { RELEASES } from '../../releases/releasesData.mjs';
import { LanguageProvider } from '../../i18n';
import WhatsNewPage from './WhatsNewPage';
import './standalone-preview.css';

const target = RELEASES.find(r => r.version === __PREVIEW_VERSION__);
const releases = __PREVIEW_PRESET__
  ? [{ ...target, highlights: target.highlights.filter(h => h.preset === __PREVIEW_PRESET__) }]
  : [target, ...RELEASES.filter(r => r !== target)];

function StandalonePreview() {
  const [lang, setLang] = useState('tr');
  const [light, setLight] = useState(false);
  const tr = lang === 'tr';
  return (
    <LanguageProvider language={lang}>
      <main className="wn-standalone">
        <header className="wnp-nav">
          <strong>Bedo</strong> / {tr ? 'Yenilikler' : 'What’s New'}
          <button onClick={() => {
            document.documentElement.lang = tr ? 'en' : 'tr';
            setLang(tr ? 'en' : 'tr');
          }}>{tr ? 'EN' : 'TR'}</button>
          <button aria-label={tr ? 'Temayı değiştir' : 'Change theme'} onClick={() => {
            document.documentElement.dataset.theme = light ? 'dark' : 'light';
            setLight(!light);
          }}>{light ? <Moon size={16} /> : <Sun size={16} />}</button>
        </header>
        <WhatsNewPage releases={releases} langCode={lang} />
      </main>
    </LanguageProvider>
  );
}

createRoot(document.getElementById('root')).render(<StandalonePreview />);
