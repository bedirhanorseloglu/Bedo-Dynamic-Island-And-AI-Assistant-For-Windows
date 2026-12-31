import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, LayoutGrid, MinusCircle, Plus, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import RealAppIcon from '../../RealAppIcon';
import { MAX_DOCK_SHORTCUTS } from '../../dock/dockShortcutsPolicy.mjs';
import { canPin, moveShortcut } from '../../dock/shortcutEditor.mjs';
import ShortcutPicker from './ShortcutPicker';
import './agent-settings.css';
import './shortcuts.css';

export default function AppsPage({ settings, updateSetting, langCode, ...catalog }) {
  const apps = settings.apps || [];
  const full = apps.length >= MAX_DOCK_SHORTCUTS;
  const tr = langCode === 'tr';
  const [adding, setAdding] = useState(false);
  const [removed, setRemoved] = useState(null);
  const trigger = useRef(null);
  const reduced = useReducedMotion();
  const close = () => {
    setAdding(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const save = next => updateSetting({ apps: next });
  const pin = app => {
    if (!canPin(apps, app)) return;
    save([...apps, { ...app, id: app.id || 'app_' + Date.now() }]);
    setRemoved(null);
    close();
  };
  const preferences = [
    ['showAppsInDock', settings.showAppsInDock !== false, tr ? 'Kısayolları adada göster' : 'Show shortcuts in the Island'],
    ['closeIslandOnAppOpen', !!settings.closeIslandOnAppOpen, tr ? 'Uygulama açılınca adayı küçült' : 'Collapse the Island after launch'],
  ];

  return (
    <div className="settings-page-body ag-page sc-page" onKeyDown={e => {
      if (adding && e.key === 'Escape') { e.stopPropagation(); close(); }
    }}>
      <section>
        <div className="ag-heading">
          <h2>{tr ? 'Kısayollar' : 'Shortcuts'} <small>{apps.length} / {MAX_DOCK_SHORTCUTS}</small></h2>
          <button type="button" ref={trigger} disabled={full} aria-expanded={adding}
            onClick={() => setAdding(!adding)}>
            {adding ? <X size={15} /> : <Plus size={15} />}
            {adding ? (tr ? 'Kapat' : 'Close') : (tr ? 'Kısayol ekle' : 'Add shortcut')}
          </button>
        </div>
        {adding && !full && <ShortcutPicker {...catalog} apps={apps} onPin={pin} langCode={langCode} />}
        {full && <p className="sc-feedback">{tr ? 'Yeni bir kısayol için önce birini kaldır.' : 'Remove a shortcut to make space.'}</p>}
        {apps.length ? (
          <div className="ag-group">
            {apps.map((app, index) => (
              <motion.div key={app.id} className="sc-item" layout={reduced ? false : 'position'}
                initial={reduced ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduced ? 0 : .2, ease: [.22, 1, .36, 1] }}>
                <button type="button" className="sc-launch" title={app.path || app.url}
                  aria-label={(tr ? 'Aç ' : 'Open ') + app.name} onClick={() => window.twocode?.openApp?.(app)}>
                  <span className="ag-icon"><RealAppIcon sc={app} size={20} /></span>
                  <strong>{app.name}</strong><ArrowUpRight size={14} />
                </button>
                {[-1, 1].map(direction => {
                  const label = direction < 0 ? (tr ? 'Yukarı taşı' : 'Move up') : (tr ? 'Aşağı taşı' : 'Move down');
                  return (
                    <button type="button" key={direction} aria-label={app.name + ' ' + label} title={label}
                      disabled={!apps[index + direction]} onClick={() => save(moveShortcut(apps, index, direction))}>
                      {direction < 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                    </button>
                  );
                })}
                <button type="button" className="sc-remove" title={tr ? 'Kaldır' : 'Remove'}
                  aria-label={app.name + (tr ? ' Kaldır' : ' Remove')} onClick={() => {
                    setRemoved({ app, index });
                    save(apps.filter(item => item.id !== app.id));
                  }}><MinusCircle size={16} /></button>
              </motion.div>
            ))}
          </div>
        ) : !adding && (
          <button type="button" className="ag-group sc-empty" onClick={() => setAdding(true)}>
            <LayoutGrid size={23} />{tr ? 'İlk uygulamanı veya web siteni ekle' : 'Add your first app or website'}
          </button>
        )}
        {removed && canPin(apps, removed.app) && (
          <div className="sc-feedback" role="status">
            {removed.app.name + (tr ? ' kaldırıldı.' : ' removed.')}
            <button type="button" onClick={() => {
              const next = apps.slice();
              next.splice(removed.index, 0, removed.app);
              save(next);
              setRemoved(null);
            }}>{tr ? 'Geri al' : 'Undo'}</button>
          </div>
        )}
      </section>
      <section className="ag-group">
        {preferences.map(([key, enabled, label]) => (
          <div key={key} className="sc-preference">
            <strong>{label}</strong>
            <button type="button" role="switch" className={'settings-switch' + (enabled ? ' on' : '')}
              aria-label={label} aria-checked={enabled} onClick={() => updateSetting({ [key]: !enabled })}><i /></button>
          </div>
        ))}
      </section>
    </div>
  );
}
