import React, { useEffect, useState } from 'react';
import InstalledAppLogo from '../installed-apps/InstalledAppLogo';
import SiteLogo from '../SiteLogo';
import { Check, RefreshCw, X } from 'lucide-react';
import { guardSites, guardTerms, toggleGuardTarget, uniqueTargets } from '../../focus/guardTargets.mjs';

function TargetLogo({ name, icon }) {
  const brand = name.toLowerCase();
  const site = guardSites.some(siteName => siteName.toLowerCase() === brand);
  return (
    <span className="guard-logo" aria-hidden="true">
      {site ? <SiteLogo brand={brand}/> : <InstalledAppLogo name={name} icon={icon}/>}
    </span>
  );
}

export default function GuardTargets({ selected, terms, ...props }) {
  const { langCode, updateSetting, installedApps, installedAppsLoading, loadInstalledApps,
    fgAppQuery, setFgAppQuery, fgCustomDraft, setFgCustomDraft, t } = props;
  const [tab, setTab] = useState('sites');
  const [saved, setSaved] = useState(false);
  const l = (tr, en) => langCode === 'tr' ? tr : en;
  const names = uniqueTargets([...selected, ...terms]);
  const icons = new Map(installedApps.map(app => [app.name, app.iconDataUrl]));
  const query = fgAppQuery.trim().toLowerCase();
  const list = tab === 'sites' ? guardSites : uniqueTargets([...icons.keys()]).filter(name => name.toLowerCase().includes(query));
  const invalid = fgCustomDraft.split(',').some(term => term.trim().length === 1);
  const toggle = name => updateSetting({ focusGuardApps: toggleGuardTarget(selected, name) });
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 1800);
    return () => clearTimeout(timer);
  }, [saved]);
  return (
    <section className="settings-card guard-targets">
      <div className="guard-heading">
        <strong>{l('Uygulamalar ve siteler', 'Apps and sites')}</strong>
        <span>{l(`${names.length} seçili`, `${names.length} selected`)}</span>
      </div>
      <div className="guard-selection">
        {selected.map(name => <button key={name} type="button" className="guard-pill"
          aria-label={l(`${name} seçimini kaldır`, `Remove ${name}`)} onClick={() => toggle(name)}>
          <TargetLogo name={name} icon={icons.get(name)}/><span>{name}</span><X size={12}/>
        </button>)}
        {terms.map(term => <button key={'term-' + term} type="button" className="guard-pill"
          onClick={() => setTab('terms')} title={l('Kelimeleri düzenle', 'Edit keywords')}>“{term}”</button>)}
        {!names.length && <span>{l('Başlamak için bir uygulama, site veya kelime seç.', 'Choose an app, site or keyword to start.')}</span>}
      </div>
      <div className="guard-segment" role="group" aria-label={l('Liste', 'List')}>
        {[['sites', l('Siteler', 'Sites')], ['apps', l('Uygulamalar', 'Apps')], ['terms', l('Kelimeler', 'Keywords')]].map(([id, label]) =>
          <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {tab === 'apps' && <div className="guard-tools">
        <input type="search" className="settings-input" aria-label={l('Uygulama ara', 'Search apps')}
          placeholder={l('Uygulama ara', 'Search apps')} value={fgAppQuery} onChange={e => setFgAppQuery(e.target.value)}/>
        <button className="guard-pill" type="button" disabled={installedAppsLoading} onClick={() => loadInstalledApps(true)}>
          <RefreshCw size={14}/>{l('Yenile', 'Refresh')}
        </button>
      </div>}
      {tab === 'terms' ? <>
        <label htmlFor="guard-terms">{l('Pencere başlığında aranacak kelimeleri virgülle ayır.', 'Separate keywords to match in window titles with commas.')}</label>
        <form className="guard-tools" onSubmit={event => {
          event.preventDefault();
          if (invalid) return;
          const value = guardTerms(fgCustomDraft).join(', ');
          setFgCustomDraft(value);
          updateSetting({ focusGuardCustom: value });
          setSaved(true);
        }}>
          <input id="guard-terms" className="settings-input" placeholder="Roblox, Fortnite" value={fgCustomDraft}
            aria-invalid={invalid} onChange={event => { setSaved(false); setFgCustomDraft(event.target.value); }}/>
          <button type="submit" className="guard-pill" disabled={invalid}>{saved ? l('Kaydedildi', 'Saved') : t('common.save')}</button>
        </form>
        {invalid && <span role="status">{l('Her kelime en az iki karakter olmalı.', 'Use at least two characters per keyword.')}</span>}
      </> : <div key={tab} className="guard-grid">
        {list.map(name => {
          const active = selected.some(value => value.toLowerCase() === name.toLowerCase());
          return <button key={name} type="button" title={name} aria-pressed={active} onClick={() => toggle(name)}>
            <TargetLogo name={name} icon={icons.get(name)}/>
            <span>{name}</span>{active && <Check size={15}/>}
          </button>;
        })}
        {!list.length && <span role="status">{installedAppsLoading ? l('Aranıyor…', 'Searching…') : l('Uygulama bulunamadı.', 'No apps found.')}</span>}
      </div>}
    </section>
  );
}
