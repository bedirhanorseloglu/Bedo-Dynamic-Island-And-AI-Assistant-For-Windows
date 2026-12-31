import InstalledAppLogo from './InstalledAppLogo';
import React, { useMemo } from 'react';
import { Check, Plus, RefreshCw } from 'lucide-react';
import {
  createDockAppFromInstalled,
  filterInstalledApps,
  isInstalledAppPinned,
} from '../../dock/installedAppsCatalog.mjs';
import './installed-apps-browser.css';

export default function InstalledAppsBrowser({
  installedApps = [],
  installedAppsLoading = false,
  installedAppsQuery = '',
  setInstalledAppsQuery,
  loadInstalledApps,
  pinnedApps = [],
  isFull = false,
  langCode = 'tr',
  onAddInstalledApp,
}) {
  const filteredApps = useMemo(
    () => filterInstalledApps(installedApps, installedAppsQuery),
    [installedApps, installedAppsQuery]
  );

  const hasQuery = Boolean(installedAppsQuery.trim());

  return (
    <section className="ai-lg-card">
      <div className="apps-lg-installed-head">
        <div className="apps-lg-installed-tools">
          <input
            type="text"
            className="settings-input apps-lg-installed-search"
            aria-label={langCode === 'tr' ? 'Uygulama ara' : 'Search apps'}
            placeholder={langCode === 'tr' ? 'Uygulama ara…' : 'Search apps…'}
            value={installedAppsQuery}
            onChange={(e) => setInstalledAppsQuery(e.target.value)}
          />
          <button
            type="button"
            className="apps-lg-mini-btn"
            disabled={installedAppsLoading}
            onClick={() => loadInstalledApps(true)}
            title={langCode === 'tr' ? 'Listeyi yenile' : 'Refresh list'}
          >
            <RefreshCw size={13} className={installedAppsLoading ? 'spin-icon' : ''} />
          </button>
        </div>
      </div>

      {installedAppsLoading && installedApps.length === 0 ? (
        <div className="apps-lg-empty">
          <RefreshCw size={16} className="spin-icon" />
          <span>
            {langCode === 'tr' ? 'Yüklü programlar taranıyor…' : 'Scanning installed programs…'}
          </span>
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="apps-lg-empty">
          <span>
            {hasQuery
              ? langCode === 'tr'
                ? 'Aramanızla eşleşen uygulama bulunamadı.'
                : 'No apps match your search.'
              : langCode === 'tr'
              ? 'Yüklü uygulama bulunamadı.'
              : 'No installed apps found.'}
          </span>
        </div>
      ) : (
        <div className="apps-lg-installed-scroll">
          <div className="apps-lg-installed-grid">
            {filteredApps.map((item) => {
              const alreadyAdded = isInstalledAppPinned(item, pinnedApps);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`apps-lg-installed-item ${alreadyAdded ? 'is-added' : ''}`}
                  disabled={isFull || alreadyAdded}
                  onClick={() => {
                    if (isFull || alreadyAdded) return;
                    onAddInstalledApp?.(createDockAppFromInstalled(item));
                  }}
                >
                  <span className="apps-lg-installed-icon">
                    <InstalledAppLogo name={item.name} icon={item.iconDataUrl} fallback={
                      <span className="apps-lg-installed-mono">
                        {item.name.slice(0, 1).toUpperCase()}
                      </span>
                    }/>
                  </span>
                  <span className="apps-lg-installed-info">
                    <strong>{item.name}</strong>
                    <small>
                      {item.source === 'store'
                        ? 'Store'
                        : langCode === 'tr'
                        ? 'Masaüstü'
                        : 'Desktop'}
                    </small>
                  </span>
                  <span className="apps-lg-installed-act">
                    {alreadyAdded ? <Check size={12} /> : <Plus size={12} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
