import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronRight, Link2, RefreshCw } from 'lucide-react';
import { connectionState, providers, recentJobs } from '../../agents/settings.mjs';
import RealAppIcon from '../../RealAppIcon';
import { ProviderSymbol } from './SettingsShared';
import AgentOptions from './AgentOptions';
import './agent-settings.css';

function AgentIcon({ id }) {
  return <span className={'ag-icon ag-' + id}>
    {id === 'gemini'
      ? <RealAppIcon sc={{ id: 'settings-cli-gemini', type: 'gemini' }} size={20} />
      : <ProviderSymbol provider={id} size={21} />}
  </span>;
}

export default function ConnectionsPage(props) {
  const { settings, updateSetting, langCode, agentIntegration: status, agentIntegrationBusy: busy,
    agentIntegrationMessage, connectAgentTools, aiHistory } = props;
  const [expanded, setExpanded] = useState(null);
  const reduced = useReducedMotion();
  const tr = langCode === 'tr';
  const jobs = recentJobs(aiHistory);
  const connected = providers.some(p => connectionState(p, status) === 'connected');
  const labels = tr
    ? { connected: 'Bağlı', available: 'Bağlı değil', missing: 'Kurulu değil', local: 'Yerel geçmiş' }
    : { connected: 'Connected', available: 'Not connected', missing: 'Not installed', local: 'Local history' };
  const action = busy ? (tr ? 'Bağlanıyor…' : 'Connecting…')
    : connected ? (tr ? 'Kurulumu yenile' : 'Refresh setup') : (tr ? 'Ajanları bağla' : 'Connect agents');

  return (
    <div className="settings-page-body ag-page">
      <section>
        <div className="ag-heading">
          <h2>{tr ? 'Bağlantılar' : 'Connections'}</h2>
          <button type="button" onClick={connectAgentTools} disabled={busy} aria-busy={busy}>
            {connected || busy ? <RefreshCw size={14} /> : <Link2 size={14} />}{action}
          </button>
        </div>
        <div className="ag-group">
          {providers.map(provider => {
            const { id, name } = provider;
            const state = connectionState(provider, status);
            const open = expanded === id;
            const key = id + 'Enabled';
            const enabled = settings[key] !== false;
            return (
              <div key={id} className="ag-entry">
                <div className="ag-row">
                  <button type="button" className="ag-open" aria-expanded={open}
                    onClick={() => setExpanded(open ? null : id)}>
                    <AgentIcon id={id} />
                    <strong>{name}</strong>
                    <span className={'ag-status ' + state} key={state}>{labels[state]}</span>
                    <ChevronRight size={15} />
                  </button>
                  <button type="button" role="switch" aria-checked={enabled}
                    aria-label={tr ? name + ' kullan' : 'Enable ' + name}
                    className={'settings-switch' + (enabled ? ' on' : '')}
                    onClick={() => updateSetting({ [key]: !enabled })}><i /></button>
                </div>
                <AnimatePresence initial={false}>
                  {open && <motion.div className="ag-reveal" initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduced ? 0 : .23, ease: [.22, 1, .36, 1] }}>
                    <AgentOptions {...props} provider={provider} tr={tr} />
                  </motion.div>}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
        <p className="ag-note" role="status">{agentIntegrationMessage || (tr
          ? 'Etkinlik bu bilgisayarda kalır. API anahtarları ve uygulama ayarları için ajan adına tıkla.'
          : 'Activity stays on this computer. Select an agent for API keys and app settings.')}</p>
      </section>

      <section>
        <div className="ag-heading">
          <h2>{tr ? 'Son görevler' : 'Recent tasks'}</h2>
          <span>{tr ? 'Bugün' : 'Today'} · {aiHistory.jobsToday || 0}</span>
        </div>
        <div className="ag-group">
          {jobs.length ? jobs.map(job => (
            <button type="button" className="ag-job" key={job.provider + '-' + job.id}
              onClick={() => window.twocode?.focusAgentWindow?.({
                agent: job.agent, file: job.file || '', title: job.title || '',
                conversationId: job.conversationId || job.threadId || '',
              })}>
              <AgentIcon id={job.provider} />
              <strong>{job.title || job.agent}</strong>
              <span>{job.agent}</span><time>{job.time}</time><ArrowUpRight size={15} />
            </button>
          )) : <p className="ag-empty">{tr ? 'İlk görevin burada görünecek.' : 'Your first task will appear here.'}</p>}
        </div>
      </section>
    </div>
  );
}
