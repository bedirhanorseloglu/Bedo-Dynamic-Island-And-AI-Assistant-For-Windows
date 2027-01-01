import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import ReleasePicker from './ReleasePicker';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import {
  formatReleaseDate,
  pickLocalizedSteps,
  pickLocalizedText,
  resolveSelectedRelease,
  stepHighlightIndex,
} from '../../releases/whatsNewViewModel.mjs';
import WhatsNewVisualStage from './WhatsNewVisualStage';
import './whats-new.css';
import './whats-new-page.css';

export default function WhatsNewPage({
  releases = [],
  langCode = 'tr',
  roboAppearance,
  onNavigateTab,
}) {
  const isTr = langCode === 'tr';
  const [selectedVer, setSelectedVer] = useState(releases[0]?.version || '');
  const [activeIndex, setActiveIndex] = useState(0);

  const activeRelease = resolveSelectedRelease(releases, selectedVer);
  const highlights = Array.isArray(activeRelease?.highlights) ? activeRelease.highlights : [];
  const safeIndex = Math.min(activeIndex, Math.max(0, highlights.length - 1));
  const activeItem = highlights[safeIndex] || highlights[0] || null;
  const resolvedRobo = resolveRoboAppearance(roboAppearance);

  useEffect(() => {
    setActiveIndex(0);
  }, [activeRelease?.version]);

  useEffect(() => {
    if (highlights.length <= 1) return undefined;
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || document.querySelector('.wnp-options') || document.querySelector('.wn-backdrop')) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.key === 'ArrowRight') {
        setActiveIndex((idx) => stepHighlightIndex(idx, 1, highlights.length));
      } else if (event.key === 'ArrowLeft') {
        setActiveIndex((idx) => stepHighlightIndex(idx, -1, highlights.length));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [highlights.length]);

  if (!activeRelease || !activeItem) return null;

  const formattedDate = formatReleaseDate(activeRelease.date, langCode);
  const howToSteps = pickLocalizedSteps(activeItem.howTo, langCode);
  const move = delta => setActiveIndex(stepHighlightIndex(safeIndex, delta, highlights.length));

  return (
    <div className="settings-page-body wnp-page" style={resolvedRobo.cssVars}>
      <div className="wnp-toolbar">
        {releases.length > 1 ? (
          <ReleasePicker label={isTr ? 'Sürüm' : 'Version'} value={'v' + activeRelease.version}
            options={releases.map(r => ({ id: r.version, text: 'v' + r.version + '  ' + formatReleaseDate(r.date, langCode) }))}
            selected={releases.indexOf(activeRelease)}
            onSelect={i => { setSelectedVer(releases[i].version); setActiveIndex(0); }} />
        ) : <strong>{activeRelease.previewLabel || 'v' + activeRelease.version}</strong>}
        <time dateTime={activeRelease.date}>{formattedDate}</time>
        {highlights.length > 1 && (
          <nav aria-label={isTr ? 'Yenilikler' : 'Highlights'}>
            <button type="button" aria-label={isTr ? 'Önceki' : 'Previous'} disabled={!safeIndex} onClick={() => move(-1)}>
              <ChevronLeft size={18} />
            </button>
            <ReleasePicker alignEnd label={isTr ? 'Yenilik seç' : 'Select highlight'}
              value={safeIndex + 1 + ' / ' + highlights.length}
              options={highlights.map(h => ({ id: h.id, text: pickLocalizedText(h.title, langCode) }))}
              selected={safeIndex} onSelect={setActiveIndex} />
            <button type="button" aria-label={isTr ? 'Sonraki' : 'Next'} disabled={safeIndex === highlights.length - 1} onClick={() => move(1)}>
              <ChevronRight size={18} />
            </button>
          </nav>
        )}
      </div>
      <section key={activeItem.id} className="wnp-caption">
        <h2 aria-live="polite">{pickLocalizedText(activeItem.title, langCode)}</h2>
        <p>{pickLocalizedText(activeItem.subtitle, langCode)}</p>
      </section>
      <WhatsNewVisualStage key={activeRelease.version} preset={activeItem.preset} appearance={resolvedRobo} langCode={langCode} />
      <section className="wnp-caption wnp-actions" key={'actions-' + activeItem.id}>
        {howToSteps.length > 0 && (
          <details onToggle={e => {
            if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' });
          }}>
            <summary>{isTr ? 'Nasıl kullanılır?' : 'How to use it'} <ChevronDown size={14} /></summary>
            <ol>{howToSteps.map((text, i) => <li key={i}>{text}</li>)}</ol>
          </details>
        )}
        {activeItem.action?.tab && onNavigateTab && (
          <button type="button" onClick={() => onNavigateTab(activeItem.action.tab)}>
            {isTr ? 'Ayarlara git' : 'Go to settings'} <ChevronRight size={14} />
          </button>
        )}
      </section>
    </div>
  );
}
