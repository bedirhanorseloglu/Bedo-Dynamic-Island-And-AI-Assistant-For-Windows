import React, { useEffect } from 'react';
import {
  Check,
  ChevronUp,
  LayoutGrid,
  Pencil,
  Power,
  RotateCw,
  Settings,
} from 'lucide-react';
import ControlCenterVolumeSlider from '../volume/ControlCenterVolumeSlider.jsx';
import { resolveUpdateTilePresentation } from './controlMenuState.mjs';
import './control-center-menu.css';
import './control-motion.css';

/**
 * Apple Liquid Glass Control Center popover anchored under the topbar `•••` button.
 */
export default function ControlCenterMenuPopover({
  volumePercent,
  isMuted,
  onVolumeChange,
  onVolumeCommit,
  onToggleMute,
  onVolumeDragStateChange,
  updateState,
  quitConfirming,
  langCode,
  t,
  onClose,
  onOpenAllApps,
  onOpenCustomize,
  onOpenSettings,
  onCheckUpdates,
  onFoldIn,
  onQuitClick,
}) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const updateMeta = resolveUpdateTilePresentation({
    updateState,
    langCode,
    defaultLabel: t('menu.updates'),
  });

  return (
    <>
      <div
        className="cc-menu-backdrop"
        onClick={(e) => {
          e.stopPropagation();
          onClose?.();
        }}
        onContextMenu={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onClose?.();
        }}
      />
      <div
        role="dialog"
        aria-label={t('common.menu')}
        className="cc-menu-popover"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <ControlCenterVolumeSlider
          volumePercent={volumePercent}
          isMuted={isMuted}
          onVolumeChange={onVolumeChange}
          onVolumeCommit={onVolumeCommit}
          onToggleMute={onToggleMute}
          onDragStateChange={onVolumeDragStateChange}
          ariaLabel={t('menu.volumeAria')}
          muteLabel={t('menu.volumeMuteTooltip')}
          unmuteLabel={t('menu.volumeUnmuteTooltip')}
          mutedText={t('menu.volumeMuted')}
        />

        <div className="cc-menu-grid">
          <button
            type="button"
            className="cc-menu-tile"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAllApps?.();
            }}
          >
            <span className="cc-menu-tile-orb" aria-hidden="true">
              <LayoutGrid size={13.5} strokeWidth={2} />
            </span>
            <span className="cc-menu-tile-label">{t('menu.allApps')}</span>
          </button>

          <button
            type="button"
            className="cc-menu-tile"
            onClick={(e) => {
              e.stopPropagation();
              onOpenCustomize?.();
            }}
          >
            <span className="cc-menu-tile-orb" aria-hidden="true">
              <Pencil size={13} strokeWidth={2} />
            </span>
            <span className="cc-menu-tile-label">{t('menu.customize')}</span>
          </button>

          <button
            type="button"
            className="cc-menu-tile"
            onClick={(e) => {
              e.stopPropagation();
              onOpenSettings?.();
            }}
          >
            <span className="cc-menu-tile-orb" aria-hidden="true">
              <Settings size={13.5} strokeWidth={2} />
            </span>
            <span className="cc-menu-tile-label">{t('menu.settings')}</span>
          </button>

          <button
            type="button"
            className={`cc-menu-tile is-update-tile ${updateMeta.statusClass}`}
            onClick={(e) => {
              e.stopPropagation();
              onCheckUpdates?.();
            }}
          >
            <span className="cc-menu-tile-orb" aria-hidden="true">
              {updateMeta.iconKind === 'check' ? (
                <Check size={13.5} strokeWidth={2.4} />
              ) : (
                <RotateCw
                  size={13}
                  strokeWidth={2}
                  className={updateMeta.spinning ? 'cc-menu-spin' : ''}
                />
              )}
            </span>
            <span className="cc-menu-tile-label">{updateMeta.label}</span>
          </button>
        </div>

        <div className="cc-menu-divider" aria-hidden="true" />

        <div className="cc-menu-footer">
          <button
            type="button"
            className="cc-menu-footer-btn"
            onClick={(e) => {
              e.stopPropagation();
              onFoldIn?.();
            }}
          >
            <ChevronUp size={14} strokeWidth={2.2} />
            <span>{t('menu.foldIn')}</span>
          </button>

          <button
            type="button"
            className={`cc-menu-footer-btn is-quit ${quitConfirming ? 'is-confirming' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onQuitClick?.();
            }}
          >
            <Power size={13} strokeWidth={2.2} />
            <span>{quitConfirming ? t('menu.sure') : t('menu.quit')}</span>
          </button>
        </div>
      </div>
    </>
  );
}
