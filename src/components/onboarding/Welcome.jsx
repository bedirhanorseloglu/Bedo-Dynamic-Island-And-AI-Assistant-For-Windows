import React, { useEffect, useRef } from 'react';
import { ArrowRight, ChevronDown, ChevronLeft } from 'lucide-react';
import { wardrobeState } from '../../wardrobe/wardrobeState.mjs';
import { finishSetup } from '../../onboarding/firstRun.mjs';
import BedoLogoMark from '../BedoLogoMark';
import ThemeSelector from '../theme/ThemeSelector';
import './welcome.css';

export default function Welcome({ settings, langCode, updateSetting, step, setStep, onClose }) {
  const tr = langCode === 'tr';
  const dialog = useRef(null);
  const title = useRef(null);
  const { appearance } = wardrobeState(settings);
  const startup = settings.startWithWindows !== false;
  const name = (settings.userName || '').trim().split(/\s+/)[0];
  const finish = (tour = false) => {
    const patch = finishSetup(settings.onboardingCompleted === false, tour);
    if (patch.onboardingCompleted) updateSetting(patch);
    onClose();
  };
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => { title.current?.focus({ preventScroll: true }); dialog.current.scrollTop = 0; }, [step]);

  const pages = tr ? [
    ['Merhaba, ben Bedo', 'Müziğin, bildirimlerin ve odak sayacın ekranının üstündeki adada bir arada.'],
    ['Bedo sana nasıl eşlik etsin?', 'Başlangıç tercihlerini ve sesimi daha sonra Ayarlar’dan değiştirebilirsin.'],
    [name ? `Hazırsın, ${name}` : 'Her şey hazır', 'Ada turunda sekmeleri dene, gözlerimin ne anlattığını gör ve kısayolları öğren. İstediğin an turu geçebilirsin.'],
  ] : [
    ['Hi, I’m Bedo', 'Your music, notifications and focus timer share one Island at the top of your screen.'],
    ['Make Bedo yours', 'You can change startup and voice preferences later in Settings.'],
    [name ? `You’re ready, ${name}` : 'You’re ready', 'Explore the tabs, see what my eyes mean and learn the shortcuts. Skip the tour at any time.'],
  ];
  const [heading, description] = pages[step - 1];

  return (
    <dialog ref={dialog} className="first-run" aria-labelledby="setup-title"
      onCancel={e => { e.preventDefault(); finish(); }}>
      <div className="setup-top">
        <span>{tr ? 'Kurulum' : 'Setup'} {step} / 3</span>
        <progress max="3" value={step} aria-label={tr ? 'Kurulum ilerlemesi' : 'Setup progress'} />
      </div>
      <div key={step} className="setup-content">
        <div className="setup-avatar"><BedoLogoMark variant="wardrobe" size={142} appearance={appearance} /></div>
        <h2 ref={title} tabIndex={-1} id="setup-title">{heading}</h2>
        <p>{description}</p>
        {step === 1 && <div className="setup-fields">
          <div className="setup-row">
            <span>{tr ? 'Dil' : 'Language'}</span>
            <div className="bedo-theme-segmented" role="group" aria-label={tr ? 'Dil' : 'Language'}>
              {['Türkçe', 'English'].map((language, index) => {
                const selected = tr === (index === 0);
                return <button key={language} type="button" aria-pressed={selected}
                  className={`bedo-theme-seg-btn ${selected ? 'is-active' : ''}`}
                  onClick={() => updateSetting({ language })}>{language}</button>;
              })}
            </div>
          </div>
          <div className="setup-row">
            <span>{tr ? 'Tema' : 'Theme'}</span>
            <ThemeSelector theme={settings.theme} langCode={langCode} onChange={theme => updateSetting({ theme })} />
          </div>
          <label className="setup-row">{tr ? 'Adın' : 'Your name'}
            <input placeholder={tr ? 'İsteğe bağlı' : 'Optional'} value={settings.userName || ''}
              onChange={e => updateSetting({ userName: e.target.value })} />
          </label>
        </div>}
        {step === 2 && <div className="setup-fields">
          <label className="setup-row">{tr ? 'Windows ile başlat' : 'Start with Windows'}
            <button type="button" role="switch" className={`settings-switch ${startup ? 'on' : ''}`}
              aria-checked={startup} onClick={() => updateSetting({ startWithWindows: !startup })}><i /></button>
          </label>
          <details>
            <summary className="setup-row">{tr ? 'Sesli asistan' : 'Voice assistant'}
              <small>{tr ? 'İsteğe bağlı' : 'Optional'} <ChevronDown size={15} /></small>
            </summary>
            <label className="setup-row">{tr ? 'Bedo’nun sesi' : 'Bedo’s voice'}
              <select value={settings.bedoVoice || 'Charon'} onChange={e => updateSetting({ bedoVoice: e.target.value })}>
                {['Charon', 'Fenrir', 'Puck', 'Aoede', 'Zephyr'].map(v => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label className="setup-row">{tr ? 'Gemini API anahtarı' : 'Gemini API key'}
              <input type="password" autoComplete="off" value={settings.geminiApiKey || ''}
                onChange={e => updateSetting({ geminiApiKey: e.target.value })} />
            </label>
          </details>
        </div>}
        {step === 3 && <p className="setup-note">{tr ? 'Turu daha sonra Ayarlar → Genel’den de başlatabilirsin.' : 'You can also start the tour later from Settings → General.'}</p>}
      </div>
      <footer>
        {step > 1 && <button type="button" onClick={() => setStep(step - 1)}><ChevronLeft size={15}/>{tr ? 'Geri' : 'Back'}</button>}
        {step !== 2 && <button type="button" onClick={() => finish()}>{step === 1 ? (tr ? 'Atla' : 'Skip') : (tr ? 'Şimdi değil' : 'Not now')}</button>}
        <button type="button" className="setup-primary" onClick={() => step < 3 ? setStep(step + 1) : finish(true)}>
          {step < 3 ? (tr ? 'Devam' : 'Continue') : (tr ? 'Ada turunu başlat' : 'Start Island tour')}<ArrowRight size={15} />
        </button>
      </footer>
    </dialog>
  );
}
