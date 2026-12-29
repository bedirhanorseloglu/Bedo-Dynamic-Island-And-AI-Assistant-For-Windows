import React from 'react';
import { Bluetooth, Check, FileText, Image as ImageIcon, Keyboard, Lock, Mic, MicOff, Palette, RotateCw, Sun, Volume2, VolumeX, Wifi } from 'lucide-react';
import { isWheelAdjustableHudType } from '../../hud/hudWheelControl.mjs';

export default function SystemHudLayer({ FileIcon, GHELPER_GPU_MODES, GHELPER_PERF_MODES, Sunrise, TouchpadIcon, ghelperStatus, handleHudHoverChange, handleHudWheel, hudOverlay, isHudHovered, isSystemHudVisible, islandMode, t }) {
  return (
        <div
          className={`morph-layer layer-hud ${hudOverlay.type === 'ghelper' ? 'is-ghelper' : ''} ${hudOverlay.type === 'phone-upload' ? `is-phone-upload phase-${hudOverlay.phase || 'done'}` : ''} ${hudOverlay.ghelper?.category === 'aura' ? `is-aura effect-${hudOverlay.ghelper.effectType || 'static'}` : ''} ${isWheelAdjustableHudType(hudOverlay.type) ? 'is-wheel-adjustable' : ''} ${isHudHovered ? 'is-hovered' : ''} ${islandMode === 'hud' || (islandMode === 'expanded' && isSystemHudVisible) ? 'is-visible' : ''}`}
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
            hudOverlay.ghelper.category === 'aura' ? (
              <div className={`hud-aura-clean effect-${hudOverlay.ghelper.effectType || 'static'}`}>
                {/* 1. Frameless Mode-Reactive Keyboard Icon */}
                <div
                  className="hud-aura-icon-box"
                  style={{
                    '--glow-color': hudOverlay.ghelper.color || '#00e5ff',
                    '--glow-color2': hudOverlay.ghelper.color2 || hudOverlay.ghelper.color || '#ff007f',
                  }}
                >
                  <Keyboard size={18} strokeWidth={2.2} className="hud-aura-icon" />
                </div>

                {/* 2. Clean Glassmorphism Typography */}
                <div className="hud-aura-text-row">
                  <span className="hud-aura-label">AURA</span>
                  <span className="hud-aura-val">{hudOverlay.ghelper.valueText || t('hud.kb.staticFallback')}</span>
                </div>

                {/* 3. Frosted Glass Spectrum Pill */}
                <div
                  className={`hud-aura-pill effect-${hudOverlay.ghelper.effectType || 'static'}`}
                  style={{
                    '--pill-color': hudOverlay.ghelper.color || '#00e5ff',
                    '--pill-color2': hudOverlay.ghelper.color2 || hudOverlay.ghelper.color || '#ff007f',
                    '--pill-gradient': hudOverlay.ghelper.gradient || `linear-gradient(90deg, ${hudOverlay.ghelper.color || '#00e5ff'}, ${hudOverlay.ghelper.color2 || hudOverlay.ghelper.color || '#ff007f'})`,
                  }}
                >
                  <div className="hud-aura-pill-flow" />
                  <div className="hud-aura-pill-sheen" />
                </div>
              </div>
            ) : (
              <div
                className={`hud-ghelper-wrap cat-${hudOverlay.ghelper.category} ${hudOverlay.ghelper.category === 'mode'
                  ? `perf-mode-${typeof hudOverlay.ghelper.modeIndex === 'number' ? hudOverlay.ghelper.modeIndex : ghelperStatus.performanceMode}`
                  : hudOverlay.ghelper.category === 'gpu'
                    ? `gpu-mode-${typeof hudOverlay.ghelper.gpuIndex === 'number' ? hudOverlay.ghelper.gpuIndex : ghelperStatus.gpuMode}`
                    : ''
                  } ${hudOverlay.ghelper.category === 'backlight' && hudOverlay.ghelper.level === 0 ? 'is-off' : ''}`}
                style={{
                  ...(hudOverlay.ghelper.category === 'mode' ? {
                    '--mode-perf-color': (GHELPER_PERF_MODES[typeof hudOverlay.ghelper.modeIndex === 'number' ? hudOverlay.ghelper.modeIndex : ghelperStatus.performanceMode] || GHELPER_PERF_MODES[0]).color,
                  } : {}),
                  ...(hudOverlay.ghelper.category === 'gpu' ? {
                    '--mode-gpu-color': (GHELPER_GPU_MODES[typeof hudOverlay.ghelper.gpuIndex === 'number' ? hudOverlay.ghelper.gpuIndex : ghelperStatus.gpuMode] || GHELPER_GPU_MODES[0]).color,
                  } : {}),
                }}
              >
                <div
                  className={`hud-notch-icon is-ghelper-icon ${hudOverlay.ghelper.category === 'mic' && hudOverlay.ghelper.isMuted ? 'is-mic-muted' : ''}`}
                >
                  {hudOverlay.ghelper.icon === 'backlight' ? (
                    <Sunrise size={18} strokeWidth={2.4} />
                  ) : hudOverlay.ghelper.icon === 'mic-mute' ? (
                    <MicOff size={18} strokeWidth={2.4} />
                  ) : hudOverlay.ghelper.icon === 'mic' ? (
                    <Mic size={18} strokeWidth={2.4} />
                  ) : hudOverlay.ghelper.category === 'mode' || hudOverlay.ghelper.icon === 'mode' ? (
                    (() => {
                      const mIdx = typeof hudOverlay.ghelper.modeIndex === 'number' ? hudOverlay.ghelper.modeIndex : ghelperStatus.performanceMode;
                      const ModeIcon = (GHELPER_PERF_MODES[mIdx] || GHELPER_PERF_MODES[0]).icon;
                      return <ModeIcon size={18} strokeWidth={2.4} />;
                    })()
                  ) : hudOverlay.ghelper.category === 'gpu' || hudOverlay.ghelper.icon === 'gpu' ? (
                    (() => {
                      const gIdx = typeof hudOverlay.ghelper.gpuIndex === 'number' ? hudOverlay.ghelper.gpuIndex : ghelperStatus.gpuMode;
                      const GpuIcon = (GHELPER_GPU_MODES[gIdx] || GHELPER_GPU_MODES[0]).icon;
                      return <GpuIcon size={18} strokeWidth={2.4} />;
                    })()
                  ) : hudOverlay.ghelper.icon === 'touchpad' ? (
                    <TouchpadIcon size={18} strokeWidth={2.4} />
                  ) : hudOverlay.ghelper.icon === 'lock' ? (
                    <Lock size={18} strokeWidth={2.4} />
                  ) : (
                    <Palette size={18} strokeWidth={2.4} />
                  )}
                </div>
                <div className="hud-ghelper-info">
                  <span className="hud-ghelper-label">{hudOverlay.ghelper.label}</span>
                  <div className="hud-ghelper-val-row">
                    {/* Backlight Level Dots */}
                    {hudOverlay.ghelper.category === 'backlight' && typeof hudOverlay.ghelper.level === 'number' && (
                      <div className="hud-level-dots">
                        {[1, 2, 3].map((step) => (
                          <span
                            key={step}
                            className={`hud-level-dot ${hudOverlay.ghelper.level >= step ? 'is-active' : ''}`}
                          />
                        ))}
                      </div>
                    )}

                    {/* Mic Pulsing State Dot */}
                    {hudOverlay.ghelper.category === 'mic' && (
                      <span className={`hud-mic-state-dot ${hudOverlay.ghelper.isMuted ? 'is-muted' : 'is-live'}`} />
                    )}

                    <span className={`hud-ghelper-val cat-${hudOverlay.ghelper.category}`}>
                      {hudOverlay.ghelper.valueText}
                    </span>
                  </div>
                </div>
              </div>
            )
          ) : (
            <>
              <div className="hud-notch-icon">
                {hudOverlay.type === 'brightness' ? (
                  <Sun size={17} strokeWidth={2.2} />
                ) : hudOverlay.muted || hudOverlay.value === 0 ? (
                  <VolumeX size={17} strokeWidth={2.2} />
                ) : (
                  <Volume2 size={17} strokeWidth={2.2} />
                )}
              </div>
              <span className="hud-notch-label">{hudOverlay.type === 'brightness' ? t('hud.brightness') : t('hud.volume')}</span>
              <div className="hud-notch-track">
                <div
                  className={`hud-notch-fill ${hudOverlay.type === 'brightness' ? 'is-brightness' : ''}`}
                  style={{
                    width: `${hudOverlay.muted ? 0 : Math.min(100, Math.max(0, hudOverlay.value))}%`,
                  }}
                />
              </div>
              <span className="hud-notch-val">
                {hudOverlay.muted ? 'Sessiz' : `${Math.round(hudOverlay.value)}%`}
              </span>
            </>
          )}
        </div>
  );
}
