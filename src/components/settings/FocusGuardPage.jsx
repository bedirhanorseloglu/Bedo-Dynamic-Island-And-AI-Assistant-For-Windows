import React from 'react';
import GuardPreview from '../focus-guard/GuardPreview';
import GuardTargets from '../focus-guard/GuardTargets';
import { guardTerms, uniqueTargets } from '../../focus/guardTargets.mjs';
import '../focus-guard/guard-settings.css';

export default function FocusGuardPage(props) {
  const { settings, updateSetting, langCode, fgStats, setFgStats } = props;
  const l = (tr, en) => langCode === 'tr' ? tr : en;
  const selected = uniqueTargets(settings.focusGuardApps || []);
  const terms = guardTerms(settings.focusGuardCustom);
  const wait = Number(settings.focusGuardWaitSec) || 5;
  const leave = Number(settings.focusGuardLeaveMin) || 5;
  const toggle = (key, label, hint) => (
    <div className="settings-row">
      <div className="row-text-col"><strong>{label}</strong>{hint && <span>{hint}</span>}</div>
      <button type="button" role="switch" aria-checked={!!settings[key]} aria-label={label}
        className={`settings-switch ${settings[key] ? 'on' : ''}`} onClick={() => updateSetting({ [key]: !settings[key] })}><i/></button>
    </div>
  );
  const timing = (key, label, options, value, unit) => (
    <div className="settings-row">
      <div className="row-text-col"><strong>{label}</strong></div>
      <div className="guard-segment" role="group" aria-label={label}>
        {options.map(n => <button type="button" key={n} aria-pressed={value === n}
          onClick={() => updateSetting({ [key]: n })}>{n} {unit}</button>)}
      </div>
    </div>
  );
  const reset = () => {
    const stats = { turnedBack: 0, openedAnyway: 0 };
    try {
      localStorage.setItem('twocode_focus_guard_stats', JSON.stringify({ ...stats, date: new Date().toISOString().slice(0, 10) }));
    } catch {}
    setFgStats(stats);
  };

  return (
    <div className="settings-page-body guard-settings">
      <div className="guard-overview">
        <GuardPreview key={wait} settings={settings} langCode={langCode}
          appLabel={selected[0] || terms[0] || 'YouTube'} wait={wait} leave={leave}/>
        <section className="settings-card guard-controls">
          {toggle('focusGuardEnabled', l('Odak koruması', 'Focus guard'),
            l('Seçtiğin uygulamaya geçtiğinde Bedo kısa bir mola önerir.', 'Bedo suggests a pause when you switch to a selected app.'))}
          {toggle('focusGuardOnlyDuringFocus', l('Yalnızca odak sayacı çalışırken', 'Only during a focus timer'))}
          {timing('focusGuardWaitSec', l('Nefes molası', 'Pause'), [3, 5, 10], wait, l('sn', 'sec'))}
          {timing('focusGuardLeaveMin', l('Tekrar hatırlat', 'Remind me in'), [5, 15, 30], leave, l('dk', 'min'))}
          <p>{l('Devam edersen Bedo bu süre boyunca aynı uygulamada mola önermez.', 'If you continue, Bedo waits this long before suggesting another pause for that app.')}</p>
        </section>
      </div>
      <GuardTargets {...props} selected={selected} terms={terms}/>
      <section className="settings-card guard-stats">
        <strong>{l('Bugün', 'Today')}</strong>
        <span>{l('Geri döndün', 'Turned back')} <b>{fgStats.turnedBack}</b></span>
        <span>{l('Devam ettin', 'Continued')} <b>{fgStats.openedAnyway}</b></span>
        <button type="button" className="guard-pill" onClick={reset} disabled={!fgStats.turnedBack && !fgStats.openedAnyway}>
          {l('Bugünü sıfırla', 'Reset today')}
        </button>
      </section>
      <p>{l('Bedo, ön plandaki pencerenin adını seçimlerinle bu cihazda karşılaştırır.', 'Bedo matches the active window title against your selections on this device.')}</p>
    </div>
  );
}
