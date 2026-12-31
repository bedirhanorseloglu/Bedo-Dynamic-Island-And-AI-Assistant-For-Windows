import React, { useState } from 'react';
import { ChevronRight, History, KeyRound, Volume2 } from 'lucide-react';
import { resolveVoiceProvider } from '../../../electron/voice-provider.mjs';
import { providers } from '../../agents/settings.mjs';
import { initialVoicePanel, voicePreferences } from '../../agents/voiceSettings.mjs';
import VoiceProviderPicker from './VoiceProviderPicker';
import VoiceService from './VoiceService';
import VoiceChoices from './VoiceChoices';
import ProviderKeyField from './ProviderKeyField';
import './agent-settings.css';
import './voice-settings.css';

const models = { gemini: 'Google Gemini', claude: 'Anthropic Claude', openai: 'OpenAI' };

function Switch({ name, field, settings, updateSetting }) {
  const enabled = settings[field] !== false;
  return <button type="button" role="switch" aria-label={name} aria-checked={enabled}
    className={'settings-switch' + (enabled ? ' on' : '')}
    onClick={() => updateSetting({ [field]: !enabled })}><i /></button>;
}

export default function AiChatPage(props) {
  const { settings, updateSetting, langCode, bedoChatHistory, setActivePage } = props;
  const tr = langCode === 'tr';
  const resolved = resolveVoiceProvider(settings);
  const [panel, setPanel] = useState(() => initialVoicePanel(resolved));
  const [editing, setEditing] = useState(null);
  const toggle = name => setPanel(current => current === name ? null : name);
  const controls = { settings, updateSetting };
  return (
    <div className="settings-page-body ag-page vc-page">
      <section className="ag-group">
        <VoiceService {...props} ready={resolved.ready} />
        <VoiceProviderPicker resolved={resolved} updateSetting={updateSetting} tr={tr} />
        {resolved.id === 'gemini' && <>
          <button type="button" className="vc-row vc-link" aria-expanded={panel === 'voices'} onClick={() => toggle('voices')}>
            <Volume2 size={17} /><strong>{tr ? 'Bedo’nun sesi' : 'Bedo’s voice'}</strong>
            <span>{settings.bedoVoice || 'Charon'}</span><ChevronRight size={15} />
          </button>
          {panel === 'voices' && <div className="vc-expand">
            <VoiceChoices {...controls} langCode={langCode} />
            <p>{tr ? 'Ses seçtiğinde Bedo bir örnek çalar ve yeniden bağlanır.' : 'Choosing a voice plays a sample and reconnects.'}</p>
          </div>}
        </>}
        <button type="button" className="vc-row vc-link" aria-expanded={panel === 'keys'}
          onClick={() => { toggle('keys'); setEditing(null); }}>
          <KeyRound size={16} /><strong>{tr ? 'API anahtarları' : 'API keys'}</strong>
          <span>{tr ? resolved.enabled.length + ' etkin' : resolved.enabled.length + ' enabled'}</span><ChevronRight size={15} />
        </button>
        {panel === 'keys' && <div className="vc-expand">
          {providers.filter(p => p.api).map(provider => {
            const title = models[provider.api];
            const open = editing === provider.id;
            const saved = settings[provider.id + 'ApiKey']?.trim();
            return (
              <div key={provider.id} className="vc-key">
                <div className="vc-row">
                  <button type="button" className="vc-edit" aria-expanded={open}
                    onClick={() => setEditing(open ? null : provider.id)}>
                    <strong>{title}</strong>
                    <span>{saved ? (tr ? 'Kayıtlı' : 'Saved') : (tr ? 'Anahtar ekle' : 'Add key')}</span>
                    <ChevronRight size={14} />
                  </button>
                  <Switch {...controls} name={title} field={provider.id + 'Enabled'} />
                </div>
                {open && <ProviderKeyField {...props} provider={provider} tr={tr} />}
              </div>
            );
          })}
        </div>}
      </section>
      <section className="ag-group">
        {voicePreferences.map(item => (
          <div key={item.key} className="vc-row">
            <strong>{item[langCode] || item.en}</strong>
            <Switch {...controls} name={item[langCode] || item.en} field={item.key} />
          </div>
        ))}
        <button type="button" className="vc-row vc-link" onClick={() => setActivePage('bedochat')}>
          <History size={17} /><strong>{tr ? 'Sohbet geçmişi' : 'Chat history'}</strong>
          <span>{bedoChatHistory.length}</span><ChevronRight size={15} />
        </button>
      </section>
    </div>
  );
}
