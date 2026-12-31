import React, { useState } from 'react';
import { Check, FilePlus2, MessageCircle, Plus } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import InstalledAppsBrowser from '../installed-apps/InstalledAppsBrowser';
import { canPin, presets, shortcutTarget } from '../../dock/shortcutEditor.mjs';

export default function ShortcutPicker({ apps, onPin, langCode, installedApps, installedAppsLoading, loadInstalledApps }) {
  const tr = langCode === 'tr';
  const [installed, setInstalled] = useState(false);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const target = shortcutTarget(name, address);
  const duplicate = tr ? 'Bu kısayol zaten eklendi.' : 'This shortcut is already pinned.';
  const invalid = tr ? 'Geçerli bir adres veya dosya yolu gir.' : 'Enter a valid address or file path.';

  async function chooseFile() {
    setError('');
    try {
      const path = await window.twocode?.pickProgramFile?.();
      if (!path) return;
      const label = path.split(/[/\\]/).pop().replace(/\.(exe|lnk)$/i, '');
      const app = shortcutTarget(label, path);
      if (!app) return setError(invalid);
      if (!canPin(apps, app)) return setError(duplicate);
      onPin(app);
    } catch {
      setError(tr ? 'Program seçilemedi.' : 'Could not select a program.');
    }
  }

  return (
    <div className="sc-picker ag-group" id="shortcut-picker">
      <div className="sc-tools">
        <div className="sc-tabs">
          <button type="button" aria-pressed={!installed} onClick={() => setInstalled(false)}>
            {tr ? 'Web siteleri' : 'Websites'}
          </button>
          <button type="button" aria-pressed={installed} onClick={() => setInstalled(true)}>
            {tr ? 'Yüklü uygulamalar' : 'Installed apps'}
          </button>
        </div>
        <button type="button" className="sc-file" onClick={chooseFile}>
          <FilePlus2 size={15} />{tr ? 'Program seç' : 'Choose program'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {installed ? (
        <InstalledAppsBrowser {...{ installedApps, installedAppsLoading, loadInstalledApps, langCode }}
          installedAppsQuery={query} setInstalledAppsQuery={setQuery} pinnedApps={apps}
          onAddInstalledApp={onPin} />
      ) : (
        <>
          <div className="sc-presets">
            {presets.map(item => {
              const app = shortcutTarget(item.name, item.url);
              const pinned = !canPin(apps, app);
              return (
                <button type="button" key={item.name} disabled={pinned} onClick={() => onPin(app)}>
                  {item.name === 'ChatGPT' ? <MessageCircle size={21} /> : <RealAppIcon sc={item} size={21} />}
                  {item.name}
                  {pinned && <Check size={12} />}
                </button>
              );
            })}
          </div>
          <form onSubmit={e => { e.preventDefault(); if (canPin(apps, target)) onPin(target); }}>
            <input aria-label={tr ? 'Kısayol adı' : 'Shortcut name'} placeholder={tr ? 'Ad' : 'Name'}
              value={name} onChange={e => setName(e.target.value)} />
            <input aria-label={tr ? 'Adres veya dosya yolu' : 'URL or path'} placeholder={tr ? 'Adres veya dosya yolu' : 'URL or path'}
              value={address} onChange={e => setAddress(e.target.value)} />
            <button type="submit" disabled={!canPin(apps, target)}><Plus size={15} />{tr ? 'Ekle' : 'Add'}</button>
          </form>
          {name.trim() && address.trim() && !canPin(apps, target) && <p role="status">{target ? duplicate : invalid}</p>}
        </>
      )}
    </div>
  );
}
