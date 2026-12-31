import React from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';

import ProviderKeyField from './ProviderKeyField';

export default function AgentOptions({
  provider, tr, settings, updateSetting, agentIntegration, chooseAntigravityIde,
  keyVerify, setKeyVerify, verifyProviderKey,
}) {
  const { id, hook, api } = provider;
  const path = settings.antigravityIdePath || agentIntegration.antigravityIdePath;
  return (
    <div className="ag-options">
      {hook && <p>{tr ? 'Bağlantı dosyası' : 'Connection file'} · <code>{hook}</code></p>}
      {id === 'antigravity' && (
        <div className="ag-tools">
          <button type="button" onClick={chooseAntigravityIde}>
            <FolderOpen size={14} />
            {path ? (tr ? 'IDE’yi değiştir' : 'Change IDE') : (tr ? 'IDE’yi bul' : 'Locate IDE')}
          </button>
          {path && <button type="button" title={path}
            onClick={() => window.twocode?.openApp?.({ type: 'native-app', path })}>
            <ExternalLink size={14} />{tr ? 'IDE’yi aç' : 'Open IDE'}
          </button>}
        </div>
      )}
      {api && <>
        <p>{tr ? 'Etkinliği görmek için API anahtarı gerekmez.' : 'You can see activity without an API key.'}</p>
        <ProviderKeyField {...{ provider, tr, settings, updateSetting, keyVerify, setKeyVerify, verifyProviderKey }} />
      </>}
    </div>
  );
}
