import React, { useState } from 'react';
import { ExternalLink, Eye, EyeOff } from 'lucide-react';

export default function ProviderKeyField({ provider, tr, settings, updateSetting, keyVerify, setKeyVerify, verifyProviderKey }) {
  const [visible, setVisible] = useState(false);
  const { id, api, url } = provider;
  const field = id + 'ApiKey';
  const value = settings[field] || '';
  const result = keyVerify[api];
  const checking = result?.state === 'checking';
  const visibilityLabel = visible ? (tr ? 'Anahtarı gizle' : 'Hide key') : (tr ? 'Anahtarı göster' : 'Show key');
  return <>
    <div className="ag-tools">
      <div className="ag-field">
        <input aria-label={tr ? 'API anahtarı' : 'API key'} autoComplete="off" spellCheck={false}
          type={visible ? 'text' : 'password'} placeholder={tr ? 'API anahtarı' : 'API key'} value={value}
          disabled={checking} onChange={e => {
            updateSetting({ [field]: e.target.value.trim() });
            setKeyVerify(prev => ({ ...prev, [api]: null }));
          }} />
        <button type="button" aria-label={visibilityLabel} onClick={() => setVisible(v => !v)}>
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
      {value && <button type="button" disabled={checking} onClick={() => verifyProviderKey(api, value)}>
        {checking ? (tr ? 'Kontrol ediliyor…' : 'Checking…')
          : result?.state === 'ok' ? (tr ? 'Doğrulandı' : 'Verified') : (tr ? 'Doğrula' : 'Verify')}
      </button>}
      <button type="button" onClick={() => window.twocode?.openExternal?.(url)}>
        {tr ? 'Anahtar al' : 'Get key'} <ExternalLink size={13} />
      </button>
    </div>
    {result?.state === 'error' && <p role="alert">{result.detail}</p>}
  </>;
}
