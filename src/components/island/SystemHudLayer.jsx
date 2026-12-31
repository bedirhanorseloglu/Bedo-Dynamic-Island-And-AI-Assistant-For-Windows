import React from 'react';
import { FileText, Image as ImageIcon } from 'lucide-react';
import GHelperIndicator from '../hud/GHelperIndicator';
import LevelIndicator from '../hud/LevelIndicator';
import { isWheelAdjustableHudType } from '../../hud/hudWheelControl.mjs';

export default function SystemHudLayer({ FileIcon, GHELPER_GPU_MODES, GHELPER_PERF_MODES, ghelperStatus, handleHudHoverChange, handleHudWheel, hudOverlay, isHudHovered, isSystemHudVisible, islandMode, t }) {
  return (
        <div
          className={`morph-layer layer-hud ${hudOverlay.type === 'ghelper' ? 'is-ghelper' : ''} ${hudOverlay.type === 'phone-upload' ? `is-phone-upload phase-${hudOverlay.phase || 'done'}` : ''} ${isWheelAdjustableHudType(hudOverlay.type) ? 'is-wheel-adjustable' : ''} ${isHudHovered ? 'is-hovered' : ''} ${islandMode === 'hud' || (islandMode === 'expanded' && isSystemHudVisible) ? 'is-visible' : ''}`}
          onMouseEnter={() => handleHudHoverChange(true)}
          onMouseLeave={() => handleHudHoverChange(false)}
          onWheel={handleHudWheel}
        >
          {hudOverlay.type === 'phone-upload' && hudOverlay.file ? (
            (() => {
              const f = hudOverlay.file;
              const isReceiving = hudOverlay.phase === 'receiving';
              const ext = String(f.ext || '').toLowerCase();
              const isDoc = ['.pdf', '.doc', '.docx', '.txt', '.md', '.rtf', '.xlsx', '.csv', '.pptx'].includes(ext);
              const sizeNum = Number(f.size) || 0;
              const sizeLabel = sizeNum <= 0
                ? ''
                : sizeNum < 1024
                  ? `${sizeNum} B`
                  : sizeNum < 1024 * 1024
                    ? `${(sizeNum / 1024).toFixed(0)} KB`
                    : `${(sizeNum / (1024 * 1024)).toFixed(1)} MB`;
              const titleText = isReceiving
                ? t('hud.transferring')
                : f.isImage
                  ? t('hud.imageReceived')
                  : isDoc
                    ? t('hud.docReceived')
                    : t('hud.fileReceived');

              return (
                <div key={`${hudOverlay.seq || 0}-${hudOverlay.phase || 'done'}`} className={`hud-phone-upload-wrap ${isReceiving ? 'is-receiving' : 'is-done'}`}>
                  <div className="hud-phone-shimmer" aria-hidden="true" />
                  <div className="hud-phone-icon-orb">
                    <span className="hud-phone-orb-ring" aria-hidden="true" />
                    <span className="hud-phone-orb-core">
                      {f.isImage ? (
                        <ImageIcon size={14} strokeWidth={2.2} />
                      ) : isDoc ? (
                        <FileText size={14} strokeWidth={2.2} />
                      ) : (
                        <FileIcon size={14} strokeWidth={2.2} />
                      )}
                    </span>
                  </div>
                  <div className="hud-phone-label-row">
                    <span className="hud-phone-title">{titleText}</span>
                    {!isReceiving && sizeLabel && (
                      <span className="hud-phone-size">{sizeLabel}</span>
                    )}
                  </div>
                  <div className="hud-phone-badge" aria-hidden="true">
                    {isReceiving ? (
                      <div className="hud-phone-wave">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : (
                      <svg className="hud-phone-check-svg" viewBox="0 0 24 24" fill="none">
                        <path
                          className="hud-phone-check-path"
                          d="M5.5 12.5L10 17L18.5 7.5"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </div>
                </div>
              );
            })()
          ) : hudOverlay.type === 'ghelper' && hudOverlay.ghelper ? (
            <GHelperIndicator
              data={hudOverlay.ghelper}
              status={ghelperStatus}
              perfModes={GHELPER_PERF_MODES}
              gpuModes={GHELPER_GPU_MODES}
              t={t}
            />
          ) : (
            <LevelIndicator overlay={hudOverlay} t={t} />
          )}
        </div>
  );
}
