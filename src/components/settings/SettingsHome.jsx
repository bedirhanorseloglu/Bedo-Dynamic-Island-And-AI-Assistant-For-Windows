import React, { useMemo } from 'react';
import { Check, ChevronRight, Plug, Search, Shirt, SlidersHorizontal, X } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark';
import { resolveEffectiveOutfit } from '../../wardrobe/holidayCatalog.mjs';
import { ProviderSymbol } from './SettingsShared';
import { homeActivity, providers, searchActivity } from '../../settings/homeActivity.mjs';
import './settings-home.css';

const links = [['wardrobe', Shirt], ['connections', Plug], ['general', SlidersHorizontal]];

function AgentIcon({ provider }) {
  return <span className="overview-agent-icon" aria-hidden="true">
    {provider === 'gemini'
      ? <img src={import.meta.env.BASE_URL + 'gemini-logo.png'} width="16" height="16" alt="" />
      : <ProviderSymbol provider={provider} size={17} />}
  </span>;
}

export default function SettingsHome({ settings, history, integration, now, greeting, query, setQuery, navigate, t, langCode }) {
  const { jobs, completed, streak } = useMemo(() => homeActivity(history, now), [history, now]);
  const filtered = useMemo(() => searchActivity(jobs, query), [jobs, query]);
  const locale = langCode === 'tr' ? 'tr-TR' : 'en-US';
  const name = settings.userName?.trim();
  const outfit = resolveEffectiveOutfit(settings.outfit, settings.seasonalOutfits, settings.countryCode || 'AUTO');
  const when = job => {
    if (!job.timestamp) return job.time;
    const date = new Date(job.timestamp);
    return date.toDateString() === now.toDateString()
      ? date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
      : date.toLocaleDateString(locale, { day: 'numeric', month: 'short',
          year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  };

  return (
    <div className="settings-page-body settings-overview">
      <section className="overview-welcome overview-glass">
        <button className="overview-avatar" type="button" aria-label={t('settings.nav.robo')} onClick={() => navigate('robo')}>
          <BedoLogoMark appearance={{ ...settings, outfit }} variant="wardrobe" size={64} />
        </button>
        <div className="overview-greeting">
          <h2>{name ? greeting + ', ' + name : greeting}</h2>
          <p>{now.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        </div>
        <div className="overview-metric">
          <strong key={completed}>{completed}</strong>
          <span>{t('settings.home.doneToday')}</span>
        </div>
        <div className="overview-metric" title={t('settings.home.streakHint')}>
          <strong key={streak}>{streak}</strong>
          <span>{t('settings.home.daysStreak')}</span>
        </div>
      </section>

      <div className="overview-columns">
        <section>
          <div className="overview-heading">
            <h3>{t('settings.home.recent')}</h3>
            <label className="overview-search">
              <Search size={14} aria-hidden="true" />
              <input type="text" aria-label={t('settings.home.searchActivity')} placeholder={t('settings.home.searchActivity')}
                value={query} onChange={e => setQuery(e.target.value)} />
              {query && <button type="button" aria-label={t('settings.home.clearSearch')} onClick={() => setQuery('')}><X size={13} /></button>}
            </label>
          </div>
          <div className="overview-glass overview-list">
            {filtered.slice(0, 8).map((job, i) => (
              <button key={job.provider + '-' + (job.id || job.timestamp || i)} type="button"
                className="overview-row" title={job.title}
                onClick={() => window.twocode?.focusAgentWindow?.({
                  agent: job.agent, title: job.title || '', file: job.file || '',
                  conversationId: job.conversationId || job.threadId || '',
                })}>
                <AgentIcon provider={job.provider} />
                <span className="overview-job">
                  <strong>{job.title || job.agent}</strong>
                  <span>{[job.agent, when(job)].filter(Boolean).join(' · ')}</span>
                </span>
                {job.status === 'done' && <Check className="overview-check" size={15} aria-label={t('settings.home.done')} />}
              </button>
            ))}
            {!filtered.length && <div className="overview-empty" role="status">
              <strong>{t(jobs.length ? 'settings.home.noMatch' : 'settings.home.empty')}</strong>
              <p>{t(jobs.length ? 'settings.home.searchHint' : 'settings.home.emptyHint')}</p>
            </div>}
          </div>
        </section>

        <aside>
          <div className="overview-heading"><h3>{t('settings.home.quick')}</h3></div>
          <div className="overview-glass overview-list">
            {links.map(([id, Icon]) => (
              <button className="overview-row" type="button" key={id} onClick={() => navigate(id)}>
                <Icon size={16} /><strong>{t('settings.nav.' + id)}</strong><ChevronRight size={14} />
              </button>
            ))}
          </div>
          <div className="overview-heading"><h3>{t('settings.nav.connections')}</h3></div>
          <div className="overview-glass overview-list">
            {providers.map(({ id, label }) => {
              const status = integration[id + 'Connected'];
              return <button type="button" key={id} className="overview-row overview-provider" onClick={() => navigate('connections')}>
                <AgentIcon provider={id} /><strong>{label}</strong>
                {typeof status === 'boolean'
                  ? <span className="overview-status" data-connected={status}>{t(status ? 'settings.home.connected' : 'settings.home.offline')}</span>
                  : <ChevronRight size={14} />}
              </button>;
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
