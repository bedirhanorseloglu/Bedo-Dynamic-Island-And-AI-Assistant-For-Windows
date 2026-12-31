import React from 'react';
import { normalizeLevel } from '../../hud/levelPresentation.mjs';
import PowerCell from '../hud/PowerCell';

export default function BatteryAlertLayer({
  batteryAlertKind, batteryPercent, chargingDetail, islandMode, t,
}) {
  if (islandMode !== 'battery') return null;
  const charging = batteryAlertKind === 'charging';
  const percent = normalizeLevel(batteryPercent);
  const percentage = t('hud.percent', { value: percent });
  const full = charging && percent === 100;
  const title = full ? 'battery.fullyCharged' : charging ? 'battery.charging' : 'battery.low';
  const detail = charging
    ? (!full && chargingDetail) || t('battery.powerConnected')
    : t('battery.plugCharger');

  return (
    <button
      key={batteryAlertKind}
      type="button"
      className={`morph-layer layer-battery is-visible ${charging ? 'is-charging' : 'is-low'}`}
    >
      <PowerCell percent={percent} percentage={percentage}/>
      <span className="power-copy">
        <span className="power-headline">{t(title)}</span>
        <span className="power-detail">{detail}</span>
      </span>
    </button>
  );
}
