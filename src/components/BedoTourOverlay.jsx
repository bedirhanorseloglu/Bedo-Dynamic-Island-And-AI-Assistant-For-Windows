import React, { useRef, useState } from 'react';
import { ArrowRight, ChevronDown, BatteryLow, BatteryCharging, Bell, Calendar, Check, ChevronLeft, MousePointer2, Settings2 } from 'lucide-react';
import RoboEyes from '../RoboEyes';
import DockTabs from './island/DockTabs';
import { createTranslator } from '../i18n';
import { resolveRoboAppearance } from '../roboAppearance.mjs';
import { tourSteps } from '../onboarding/firstRun.mjs';
import { generalShortcuts } from '../settings/generalShortcuts.mjs';
import './onboarding/tour.css';

const signals = [
  ['charging', 'Şarj', 'Charging', BatteryCharging, '#47d990'],
  ['low-battery', 'Düşük pil', 'Low battery', BatteryLow, '#ff646b'],
  ['unread', 'Bildirim', 'Notification', Bell, '#ffb842'],
  ['agenda', 'Etkinlik', 'Event', Calendar, '#58baff'],
];

function KeyExample({ langCode }) {
  const [choice, setChoice] = useState(0);
  const shortcuts = generalShortcuts(langCode).slice(0, 3);
  const labels = langCode === 'tr' ? ['Adayı aç', 'Gizle veya göster', 'Bedo'] : ['Open Island', 'Hide or show', 'Bedo'];
  return <>
    {shortcuts.map(({ label }, i) => (
      <button type="button" className="guide-option" key={i} aria-pressed={i === choice}
        title={label} onClick={() => setChoice(i)}>{labels[i]}</button>
    ))}
    <span className="guide-keys" aria-live="polite">
      {shortcuts[choice].keys.map(key => <kbd key={key}>{key}</kbd>)}
    </span>
  </>;
}

export default function BedoTourOverlay({ open, settings, langCode, step, onStepChange, onComplete, onSkip }) {
  const [topics, setTopics] = useState(false);
  const topicButton = useRef(null);
  const [signal, setSignal] = useState('charging');
  if (!open) return null;
  const appearance = resolveRoboAppearance(settings);
  const tr = langCode === 'tr';
  const pages = tourSteps(settings, langCode);
  const page = pages[step];
  const last = step === pages.length - 1;
  const pickTopic = index => {
    setTopics(false);
    onStepChange(index);
    topicButton.current?.focus({ preventScroll: true });
  };
  const selectTab = id => {
    const index = pages.findIndex(item => item.tab === id);
    if (index >= 0) onStepChange(index);
  };
  const status = page.id === 'signals' ? signal : page.id === 'alerts' ? 'unread' : page.id === 'cal' ? 'agenda' : null;
  return (
    <section className="island-guide" style={appearance.cssVars} aria-label={tr ? 'Ada turu' : 'Island tour'}
      onClick={e => e.stopPropagation()} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
      onKeyDown={e => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'Escape') {
          if (topics) pickTopic(step);
          else onSkip();
        }
        else if (topics) return;
        else if (e.key === 'ArrowLeft' && step > 0) onStepChange(step - 1);
        else if (e.key === 'ArrowRight' && !last) onStepChange(step + 1);
        else return;
        e.stopPropagation();
        e.preventDefault();
      }}>
      <header>
        <button type="button" className="guide-topics" ref={topicButton} aria-expanded={topics}
          aria-label={tr ? 'Tur konuları' : 'Tour topics'} onClick={() => setTopics(!topics)}>
          {tr ? 'Konular' : 'Topics'} <b>{step + 1} / {pages.length}</b><ChevronDown size={13}/>
        </button>
        <button type="button" className="guide-skip" onClick={onSkip}>{tr ? 'Turu geç' : 'Skip tour'}</button>
      </header>
      <div className="guide-face" key={page.id}>
        <RoboEyes mood={step === 0 || last ? 'happy' : 'normal'} size="large" trackCursor={false}
          blinkingEnabled={false} outfit={appearance.outfit} seasonalOutfits={appearance.seasonalOutfits}
          countryCode={settings.countryCode} demoEyeState={status} />
      </div>
      {topics ? (
        <nav className="guide-index" aria-label={tr ? 'Tur konuları' : 'Tour topics'}>
          {pages.map((item, index) => (
            <button type="button" key={item.id} onClick={() => pickTopic(index)}
              aria-current={index === step ? 'step' : undefined}>
              <span>{index + 1}</span>{item.id === 'intro' ? (tr ? 'Adayı aç' : 'Open the Island') : item.title}
            </button>
          ))}
        </nav>
      ) : <>
      <div className="guide-copy" aria-live="polite" aria-atomic="true">
        <div key={page.id}>
          <h3>{page.title}</h3>
          <p>{page.text}</p>
        </div>
      </div>
      <div className="guide-example">
        {step === 0 && <span><MousePointer2 size={15}/>{tr ? 'Sol üstteki Konular’dan istediğin adıma geç.' : 'Use Topics at the top left to jump to any step.'}</span>}
        {page.id === 'signals' && signals.map(([id, turkish, english, Icon, color]) => (
          <button type="button" className="guide-option" key={id} aria-pressed={signal === id}
            style={{ '--signal': color }} onClick={() => setSignal(id)}>
            <Icon size={15}/>{tr ? turkish : english}
          </button>
        ))}
        {page.tab && <DockTabs visible activeTab={page.tab} onSelect={selectTab} t={createTranslator(langCode)} />}
        {page.id === 'alerts' && <span><Bell size={15}/>{tr ? 'Ayarlar → Bildirimler’den hangi uygulamaların görüneceğini seç.' : 'Choose which apps appear in Settings → Notifications.'}</span>}
        {page.keys && <KeyExample langCode={langCode} />}
        {last && <span><Settings2 size={15}/>{tr ? 'Turu tekrarlamak için Ayarlar → Genel → Ada turunu başlat' : 'Replay from Settings → General → Start Island tour'}</span>}
      </div>
      <footer>
        <button type="button" className="guide-back" disabled={!step} onClick={() => onStepChange(step - 1)}>
          <ChevronLeft size={14}/>{tr ? 'Geri' : 'Back'}
        </button>
        <nav aria-label={tr ? 'Tur adımları' : 'Tour steps'} className="guide-steps">
          {pages.map(({ id, title }, index) => (
            <button type="button" key={id} aria-label={title} title={title}
              aria-current={step === index ? 'step' : undefined} className={index < step ? 'visited' : ''}
              onClick={() => onStepChange(index)} />
          ))}
        </nav>
        <button type="button" className="guide-next" onClick={last ? onComplete : () => onStepChange(step + 1)}>
          {last ? (tr ? 'Bitir' : 'Done') : (tr ? 'Devam' : 'Next')}
          {last ? <Check size={14}/> : <ArrowRight size={14}/>}
        </button>
      </footer>
      </>}
    </section>
  );
}
