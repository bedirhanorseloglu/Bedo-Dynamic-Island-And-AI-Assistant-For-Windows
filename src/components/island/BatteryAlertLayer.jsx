import React from 'react';

export default function BatteryAlertLayer({ batteryAlertKind, batteryPercent, islandMode, langCode, resolvedCollapsedModeRef, setIslandMode, t }) {
  return (
        <div
          className={`morph-layer layer-battery ${islandMode === 'battery' ? 'is-visible' : ''} ${batteryAlertKind === 'charging' ? 'is-charging' : 'is-low'}`}
          onClick={() => setIslandMode(resolvedCollapsedModeRef.current)}
        >
          {islandMode === 'battery' && (
            <>
              <div className="battery-alert-left">
                <div className="battery-icon-badge">
                  {batteryAlertKind === 'charging' ? (
                    <div className="battery-charging-graphic">
                      <svg className="battery-capsule-svg" width="32" height="18" viewBox="0 0 32 18" fill="none">
                        <rect x="1" y="1" width="26" height="16" rx="4.5" stroke="#30D158" strokeWidth="2" />
                        <rect x="3.5" y="3.5" width={Math.max(3.5, (21 * Math.min(100, Math.max(0, batteryPercent))) / 100)} height="11" rx="2.5" fill="#30D158" className="battery-fill-rect" />
                        <path d="M29 6.5V11.5" stroke="#30D158" strokeWidth="2.2" strokeLinecap="round" />
                      </svg>
                    </div>
                  ) : (
                    <div className="battery-low-graphic">
                      <svg className="battery-capsule-svg" width="32" height="18" viewBox="0 0 32 18" fill="none">
                        <rect x="1" y="1" width="26" height="16" rx="4.5" stroke="#FF453A" strokeWidth="2" />
                        <rect x="3.5" y="3.5" width={Math.max(3.5, (21 * Math.min(25, Math.max(0, batteryPercent))) / 100)} height="11" rx="2.5" fill="#FF453A" className="battery-low-fill-rect" />
                        <path d="M29 6.5V11.5" stroke="#FF453A" strokeWidth="2.2" strokeLinecap="round" />
                      </svg>
                      <div className="battery-warning-mark">!</div>
                    </div>
                  )}
                </div>
              </div>

              <div className="battery-alert-center">
                <div className="battery-alert-headline">
                  <strong>
                    {batteryAlertKind === 'charging' ? t('battery.charging') : t('battery.low')}
                  </strong>
                  <span className="battery-alert-pct-pill">
                    {langCode === 'tr' ? `%${batteryPercent}` : `${batteryPercent}%`}
                  </span>
                </div>
                <span className="battery-alert-sub">
                  {batteryAlertKind === 'charging' ? t('battery.powerConnected') : t('battery.plugCharger')}
                </span>
              </div>

              <div className="battery-alert-right">
                <div className="battery-mini-bar-wrap">
                  <div className="battery-mini-bar-track">
                    <div
                      className="battery-mini-bar-fill"
                      style={{ width: `${Math.min(100, Math.max(5, batteryPercent))}%` }}
                    >
                      {batteryAlertKind === 'charging' && <div className="battery-bar-shimmer" />}
                    </div>
                  </div>
                  <span className="battery-mini-bar-label">
                    {batteryAlertKind === 'charging' ? t('battery.chargingPill') : t('battery.criticalPill')}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
  );
}
