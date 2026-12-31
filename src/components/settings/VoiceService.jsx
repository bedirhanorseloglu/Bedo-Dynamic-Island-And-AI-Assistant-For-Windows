import React from 'react';
import { Power } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark';

export default function VoiceService({ settings, langCode, bedoStatus, setBedoStatus, bedoBusy, setBedoBusy, pythonBootstrap, ready }) {
  const tr = langCode === 'tr';
  const bedoIsReady = Boolean(bedoStatus.running && !bedoStatus.paused);
  const isBootstrappingPython = pythonBootstrap.state === 'downloading-python' || pythonBootstrap.state === 'installing-deps';
  const bedoPillLabel = !bedoStatus.available
    ? isBootstrappingPython
      ? (langCode === 'tr' ? 'Arka planda hazırlanıyor…' : 'Preparing runtime…')
      : (langCode === 'tr' ? 'Köprü bulunamadı' : 'Bridge missing')
    : !bedoStatus.running
      ? (langCode === 'tr' ? 'Çevrimdışı' : 'Offline')
      : bedoStatus.paused
        ? (langCode === 'tr' ? 'Uyku Modu' : 'Sleeping')
        : bedoStatus.jarvisState === 'SPEAKING'
          ? (langCode === 'tr' ? 'Konuşuyor' : 'Speaking')
          : bedoStatus.jarvisState === 'THINKING'
            ? (langCode === 'tr' ? 'Düşünüyor' : 'Thinking')
            : (langCode === 'tr' ? 'Dinliyor' : 'Listening');

  const handleToggleBedoService = async () => {
    if (bedoBusy) return;
    setBedoBusy(true);
    try {
      if (!bedoStatus.running) {
        const res = await window.twocode?.bedoStart?.({
          startPaused: false,
          enableWake: settings.bedoEnableWake !== false,
          enableClap: false,
        });
        if (res?.status) setBedoStatus(res.status);
      } else {
        await window.twocode?.bedoSetPaused?.(!bedoStatus.paused);
      }
    } finally {
      setBedoBusy(false);
    }
  };

  const handleStopBedoService = async () => {
    if (bedoBusy || !bedoStatus.running) return;
    setBedoBusy(true);
    try {
      const res = await window.twocode?.bedoStop?.();
      if (res?.status) setBedoStatus(res.status);
    } finally {
      setBedoBusy(false);
    }
  };

  const stopLabel = tr ? 'Servisi durdur' : 'Stop service';
  return (
    <div className="vc-service">
      <BedoLogoMark size={44} appearance={settings} />
      <div className="vc-name">
        <strong>Bedo</strong>
        <span key={bedoPillLabel} role="status" className={bedoIsReady ? 'is-ready' : ''}>{bedoPillLabel}</span>
      </div>
      <button type="button" disabled={bedoBusy || !bedoStatus.available || (!bedoStatus.running && !ready)}
        onClick={handleToggleBedoService}>
        {!bedoStatus.running ? (tr ? 'Başlat' : 'Start') : bedoStatus.paused
          ? (tr ? 'Uyandır' : 'Wake up') : (tr ? 'Uyut' : 'Sleep')}
      </button>
      {bedoStatus.running && <button type="button" disabled={bedoBusy} onClick={handleStopBedoService}
        title={stopLabel} aria-label={stopLabel}><Power size={16} /></button>}
    </div>
  );
}
