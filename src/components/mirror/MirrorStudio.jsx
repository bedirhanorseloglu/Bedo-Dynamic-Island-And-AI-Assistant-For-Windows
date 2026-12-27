import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CameraOff,
  Check,
  FlipHorizontal2,
  Grid3x3,
  Pause,
  Play,
  RefreshCw,
  Sun,
  SwitchCamera,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { playRoboSound } from '../../sounds';
import RoboEyes from '../../RoboEyes';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import {
  DEFAULT_MIRROR_PREFS,
  MIRROR_STORAGE_KEY,
  buildMirrorVideoFilter,
  buildMirrorVideoTransform,
  classifyCameraError,
  formatZoomLabel,
  getMirrorLook,
  getMirrorRingLight,
  getMirrorZoomScale,
  getNextMirrorLookId,
  getNextRingLightId,
  getNextZoomIndex,
  sanitizeMirrorPrefs,
} from '../../mirror/mirrorState.mjs';
import './mirror.css';

function loadSavedPrefs() {
  try {
    const raw = window.localStorage?.getItem(MIRROR_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MIRROR_PREFS };
    return sanitizeMirrorPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MIRROR_PREFS };
  }
}

function savePrefs(prefs) {
  try {
    window.localStorage?.setItem(MIRROR_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function errorKeyForCode(code) {
  switch (code) {
    case 'permission-denied':
      return 'mirror.error.permissionDenied';
    case 'no-device':
      return 'mirror.error.noDevice';
    case 'in-use':
      return 'mirror.error.inUse';
    default:
      return 'mirror.error.unavailable';
  }
}

export default function MirrorStudio({ onClose, soundEnabled = true, roboAppearance }) {
  const { t } = useI18n();
  const resolvedBedo = useMemo(() => resolveRoboAppearance(roboAppearance), [roboAppearance]);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const toastTimerRef = useRef(null);
  const flashTimerRef = useRef(null);

  const [prefs, setPrefs] = useState(() => loadSavedPrefs());
  const [cameraState, setCameraState] = useState('connecting'); // 'connecting' | 'live' | 'error'
  const [errorCode, setErrorCode] = useState(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [videoDevices, setVideoDevices] = useState([]);
  const [deviceIndex, setDeviceIndex] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const activeDeviceId = videoDevices[deviceIndex]?.deviceId || null;

  const updatePrefs = useCallback((updater) => {
    setPrefs((prev) => {
      const next = sanitizeMirrorPrefs(typeof updater === 'function' ? updater(prev) : { ...prev, ...updater });
      savePrefs(next);
      return next;
    });
  }, []);

  const showToast = useCallback((message) => {
    setToastMessage(message);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 1800);
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Initialize camera stream & enumerate video devices
  useEffect(() => {
    let active = true;
    let markedLive = false;
    let readyFallbackTimer = null;
    let frameReadyCleanup = null;

    setCameraState('connecting');
    setErrorCode(null);
    setIsFrozen(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setErrorCode('unavailable');
      return undefined;
    }

    const markLive = () => {
      if (!active || markedLive) return;
      markedLive = true;
      if (readyFallbackTimer) {
        clearTimeout(readyFallbackTimer);
        readyFallbackTimer = null;
      }
      if (frameReadyCleanup) {
        frameReadyCleanup();
        frameReadyCleanup = null;
      }
      setCameraState('live');
    };

    const videoConstraints = activeDeviceId
      ? {
          deviceId: { exact: activeDeviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }
      : {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        };

    navigator.mediaDevices
      .getUserMedia({ video: videoConstraints, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          const playPromise = videoEl.play?.();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {});
          }

          if (videoEl.readyState >= 2) {
            markLive();
          } else {
            const onReady = () => markLive();
            videoEl.addEventListener('loadeddata', onReady, { once: true });
            videoEl.addEventListener('playing', onReady, { once: true });
            frameReadyCleanup = () => {
              videoEl.removeEventListener('loadeddata', onReady);
              videoEl.removeEventListener('playing', onReady);
            };
            readyFallbackTimer = setTimeout(markLive, 900);
          }
        } else {
          markLive();
        }

        // Enumerate devices after permission is granted so labels/IDs are populated
        navigator.mediaDevices
          .enumerateDevices?.()
          .then((devices) => {
            if (!active) return;
            const cams = devices.filter((d) => d.kind === 'videoinput');
            setVideoDevices(cams);
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (!active) return;
        setCameraState('error');
        setErrorCode(classifyCameraError(err));
      });

    return () => {
      active = false;
      if (readyFallbackTimer) {
        clearTimeout(readyFallbackTimer);
        readyFallbackTimer = null;
      }
      if (frameReadyCleanup) {
        frameReadyCleanup();
        frameReadyCleanup = null;
      }
      stopStream();
    };
  }, [activeDeviceId, retryNonce, stopStream]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      clearTimeout(toastTimerRef.current);
      clearTimeout(flashTimerRef.current);
    };
  }, []);

  const handleToggleFreeze = useCallback(() => {
    if (cameraState !== 'live' || !videoRef.current) return;
    playRoboSound('tap', soundEnabled);
    setIsFrozen((prev) => {
      const next = !prev;
      if (next) {
        videoRef.current?.pause?.();
      } else {
        videoRef.current?.play?.().catch(() => {});
      }
      return next;
    });
  }, [cameraState, soundEnabled]);

  const handleCycleZoom = useCallback(() => {
    playRoboSound('tap', soundEnabled);
    updatePrefs((prev) => ({ ...prev, zoomIndex: getNextZoomIndex(prev.zoomIndex) }));
  }, [soundEnabled, updatePrefs]);

  const handleCycleLook = useCallback(() => {
    playRoboSound('tap', soundEnabled);
    updatePrefs((prev) => ({ ...prev, lookId: getNextMirrorLookId(prev.lookId) }));
  }, [soundEnabled, updatePrefs]);

  const handleCycleLight = useCallback(() => {
    playRoboSound('tap', soundEnabled);
    updatePrefs((prev) => ({ ...prev, ringLightId: getNextRingLightId(prev.ringLightId) }));
  }, [soundEnabled, updatePrefs]);

  const handleToggleFlip = useCallback(() => {
    playRoboSound('tap', soundEnabled);
    updatePrefs((prev) => ({ ...prev, mirrored: !prev.mirrored }));
  }, [soundEnabled, updatePrefs]);

  const handleToggleGrid = useCallback(() => {
    playRoboSound('tap', soundEnabled);
    updatePrefs((prev) => ({ ...prev, showGrid: !prev.showGrid }));
  }, [soundEnabled, updatePrefs]);

  const handleSwitchCamera = useCallback(() => {
    if (videoDevices.length <= 1) return;
    playRoboSound('tap', soundEnabled);
    setDeviceIndex((prev) => (prev + 1) % videoDevices.length);
  }, [soundEnabled, videoDevices.length]);

  const handleRetry = useCallback(() => {
    playRoboSound('tap', soundEnabled);
    setRetryNonce((n) => n + 1);
  }, [soundEnabled]);

  const handleCaptureSnapshot = useCallback(async () => {
    const videoEl = videoRef.current;
    if (cameraState !== 'live' || !videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return;

    playRoboSound('focused', soundEnabled);
    setShutterFlash(true);
    clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setShutterFlash(false), 220);

    try {
      const scale = getMirrorZoomScale(prefs.zoomIndex);
      const srcW = videoEl.videoWidth;
      const srcH = videoEl.videoHeight;
      const cropW = srcW / scale;
      const cropH = srcH / scale;
      const cropX = (srcW - cropW) / 2;
      const cropY = (srcH - cropH) / 2;

      const canvas = document.createElement('canvas');
      canvas.width = srcW;
      canvas.height = srcH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cssFilter = buildMirrorVideoFilter({
        lookId: prefs.lookId,
        ringLightId: prefs.ringLightId,
      });
      if (cssFilter !== 'none') {
        ctx.filter = cssFilter;
      }

      ctx.save();
      if (prefs.mirrored) {
        ctx.translate(srcW, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, srcW, srcH);
      ctx.restore();

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;

      if (navigator.clipboard?.write && typeof window.ClipboardItem !== 'undefined') {
        try {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
          showToast(t('mirror.toast.copied'));
          return;
        } catch {
          // Fall through to file download
        }
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bedo-mirror-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t('mirror.toast.saved'));
    } catch {
      // Ignore snapshot errors silently
    }
  }, [cameraState, prefs.lookId, prefs.mirrored, prefs.ringLightId, prefs.zoomIndex, showToast, soundEnabled, t]);

  // Keyboard shortcuts while Mirror Studio is active
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        event.preventDefault();
        onClose?.();
      } else if (key === ' ') {
        event.preventDefault();
        handleToggleFreeze();
      } else if (key === 'g') {
        event.preventDefault();
        handleToggleGrid();
      } else if (key === 'l') {
        event.preventDefault();
        handleCycleLight();
      } else if (key === 'f') {
        event.preventDefault();
        handleToggleFlip();
      } else if (key === 'z') {
        event.preventDefault();
        handleCycleZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCycleLight, handleCycleZoom, handleToggleFlip, handleToggleFreeze, handleToggleGrid, onClose]);

  const activeLook = useMemo(() => getMirrorLook(prefs.lookId), [prefs.lookId]);
  const activeLight = useMemo(() => getMirrorRingLight(prefs.ringLightId), [prefs.ringLightId]);
  const zoomLabel = useMemo(() => formatZoomLabel(prefs.zoomIndex), [prefs.zoomIndex]);

  const videoStyle = useMemo(
    () => ({
      filter: buildMirrorVideoFilter({
        lookId: prefs.lookId,
        ringLightId: prefs.ringLightId,
      }),
      transform: buildMirrorVideoTransform({
        mirrored: prefs.mirrored,
        zoomIndex: prefs.zoomIndex,
      }),
    }),
    [prefs.lookId, prefs.mirrored, prefs.ringLightId, prefs.zoomIndex],
  );

  const ringLightActive = activeLight.id !== 'off';
  const hudCalm = cameraState === 'live' && !isHovered && !isFrozen && !toastMessage;

  return (
    <motion.div
      className={`mirror-studio ${ringLightActive ? 'has-ring-light' : ''} ${hudCalm ? 'is-hud-calm' : ''}`}
      style={{
        '--mirror-ring-color': activeLight.color,
        '--mirror-ring-alpha': activeLight.glowAlpha,
      }}
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Live Video Surface */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`mirror-studio-video ${cameraState === 'live' ? 'is-ready' : ''}`}
        style={videoStyle}
      />

      {/* Optical Vignette + Hairline Specular Rim */}
      <div className="mirror-studio-vignette" aria-hidden="true" />

      {/* Dynamic Studio Ring Light (Illuminates perimeter in dark rooms) */}
      <div
        className={`mirror-studio-ring-light ${ringLightActive ? 'is-on' : ''}`}
        aria-hidden="true"
      />

      {/* Rule-of-Thirds & Center Reticle Overlay */}
      <AnimatePresence>
        {prefs.showGrid && cameraState === 'live' && (
          <motion.div
            className="mirror-studio-grid"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            aria-hidden="true"
          >
            <span className="mirror-grid-line is-v1" />
            <span className="mirror-grid-line is-v2" />
            <span className="mirror-grid-line is-h1" />
            <span className="mirror-grid-line is-h2" />
            <span className="mirror-grid-reticle" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Optical Shutter Flash */}
      <AnimatePresence>
        {shutterFlash && (
          <motion.div
            className="mirror-studio-flash"
            initial={{ opacity: 0.9 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Connecting State: Bedo × Apple Liquid Glass Lens */}
      <AnimatePresence>
        {cameraState === 'connecting' && (
          <motion.div
            className="mirror-studio-state is-connecting"
            style={{
              ...resolvedBedo.cssVars,
              '--mirror-bedo-eye': resolvedBedo.eyeColorHex,
              '--mirror-bedo-rgb': resolvedBedo.bodyRgb,
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            role="status"
            aria-live="polite"
          >
            <div className="mirror-glass-sheen" aria-hidden="true" />
            <div className="mirror-connecting-stack">
              <div className="mirror-bedo-orb-wrap" aria-hidden="true">
                <span className="mirror-bedo-orb-bloom" />
                <div className="mirror-bedo-glass-orb">
                  <span className="mirror-bedo-orb-specular" />
                  <span className="mirror-bedo-orb-rim" />
                  <div className="mirror-bedo-orb-face">
                    <RoboEyes
                      mood="normal"
                      active={true}
                      trackCursor={false}
                      blinkingEnabled={roboAppearance?.blinkingEnabled !== false}
                      outfit={resolvedBedo.outfit}
                      seasonalOutfits={resolvedBedo.seasonalOutfits}
                      countryCode={roboAppearance?.countryCode || 'AUTO'}
                      size="normal"
                    />
                  </div>
                </div>
              </div>
              <div className="mirror-bedo-status-pill">
                <span className="mirror-bedo-status-text">{t('mirror.status.connecting')}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Error / No-Camera State */}
      <AnimatePresence>
        {cameraState === 'error' && (
          <motion.div
            className="mirror-studio-state is-error"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="mirror-error-emblem" aria-hidden="true">
              <CameraOff size={18} strokeWidth={1.8} />
            </div>
            <div className="mirror-error-copy">
              <strong>{t(errorKeyForCode(errorCode))}</strong>
              <span>{t('mirror.error.hint')}</span>
            </div>
            <motion.button
              type="button"
              className="mirror-retry-pill"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleRetry}
            >
              <RefreshCw size={12} strokeWidth={2.2} />
              <span>{t('mirror.retry')}</span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Floating Spatial HUD */}
      <div className="mirror-studio-top-hud">
        {cameraState === 'live' && isFrozen ? (
          <div className="mirror-status-pill is-frozen">
            <i className="mirror-status-dot" aria-hidden="true" />
            <span>{t('mirror.status.frozen')}</span>
          </div>
        ) : (
          <span />
        )}

        <AnimatePresence>
          {toastMessage ? (
            <motion.div
              key="toast"
              className="mirror-toast-pill"
              initial={{ opacity: 0, y: -6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.96 }}
              transition={{ duration: 0.18 }}
            >
              <Check size={12} strokeWidth={2.5} />
              <span>{toastMessage}</span>
            </motion.div>
          ) : (
            cameraState === 'live' &&
            (activeLook.id !== 'natural' || ringLightActive || !prefs.mirrored) && (
              <motion.div
                key="meta"
                className="mirror-meta-pill"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {activeLook.id !== 'natural' && <span>{t(activeLook.labelKey)}</span>}
                {ringLightActive && <span>{t(activeLight.labelKey)}</span>}
                {!prefs.mirrored && <span>{t('mirror.action.flipTrue')}</span>}
              </motion.div>
            )
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Floating Liquid-Glass Control Dock */}
      <div className="mirror-studio-dock-wrap">
        <div className="mirror-studio-dock" role="toolbar" aria-label={t('live.mirror')}>
          {cameraState === 'live' && (
            <>
              {/* Optical Zoom */}
              <motion.button
                type="button"
                className={`mirror-dock-chip ${prefs.zoomIndex > 0 ? 'is-active' : ''}`}
                whileTap={{ scale: 0.93 }}
                onClick={handleCycleZoom}
                title={`${t('mirror.action.zoom')} (Z)`}
                aria-label={t('mirror.action.zoom')}
              >
                <span className="mirror-zoom-label">{zoomLabel}</span>
              </motion.button>

              {/* Photographic Look */}
              <motion.button
                type="button"
                className={`mirror-dock-chip mirror-look-chip ${activeLook.id !== 'natural' ? 'is-active' : ''}`}
                whileTap={{ scale: 0.93 }}
                onClick={handleCycleLook}
                title={t('mirror.action.look')}
                aria-label={t('mirror.action.look')}
              >
                <i
                  className="mirror-look-swatch"
                  style={{ background: activeLook.swatch }}
                  aria-hidden="true"
                />
                <span>{t(activeLook.labelKey)}</span>
              </motion.button>

              <span className="mirror-dock-sep" aria-hidden="true" />

              {/* Studio Ring Light */}
              <motion.button
                type="button"
                className={`mirror-dock-icon ${ringLightActive ? 'is-active is-light-on' : ''}`}
                style={ringLightActive ? { '--dock-accent': activeLight.color } : undefined}
                whileTap={{ scale: 0.91 }}
                onClick={handleCycleLight}
                title={`${t('mirror.action.light')}: ${t(activeLight.labelKey)} (L)`}
                aria-label={t('mirror.action.light')}
                aria-pressed={ringLightActive}
              >
                <Sun size={14} strokeWidth={2} />
              </motion.button>

              {/* Flip Mirror / True View */}
              <motion.button
                type="button"
                className={`mirror-dock-icon ${!prefs.mirrored ? 'is-active' : ''}`}
                whileTap={{ scale: 0.91 }}
                onClick={handleToggleFlip}
                title={`${prefs.mirrored ? t('mirror.action.flipMirrored') : t('mirror.action.flipTrue')} (F)`}
                aria-label={prefs.mirrored ? t('mirror.action.flipMirrored') : t('mirror.action.flipTrue')}
                aria-pressed={!prefs.mirrored}
              >
                <FlipHorizontal2 size={14} strokeWidth={2} />
              </motion.button>

              {/* Rule-of-Thirds Grid */}
              <motion.button
                type="button"
                className={`mirror-dock-icon ${prefs.showGrid ? 'is-active' : ''}`}
                whileTap={{ scale: 0.91 }}
                onClick={handleToggleGrid}
                title={`${t('mirror.action.grid')} (G)`}
                aria-label={t('mirror.action.grid')}
                aria-pressed={prefs.showGrid}
              >
                <Grid3x3 size={14} strokeWidth={2} />
              </motion.button>

              {/* Freeze / Resume */}
              <motion.button
                type="button"
                className={`mirror-dock-icon ${isFrozen ? 'is-active is-frozen' : ''}`}
                whileTap={{ scale: 0.91 }}
                onClick={handleToggleFreeze}
                title={`${isFrozen ? t('mirror.action.resume') : t('mirror.action.freeze')} (Space)`}
                aria-label={isFrozen ? t('mirror.action.resume') : t('mirror.action.freeze')}
                aria-pressed={isFrozen}
              >
                {isFrozen ? <Play size={13} strokeWidth={2.2} /> : <Pause size={13} strokeWidth={2.2} />}
              </motion.button>

              {/* Snapshot Capture */}
              <motion.button
                type="button"
                className="mirror-dock-icon is-shutter"
                whileTap={{ scale: 0.88 }}
                onClick={handleCaptureSnapshot}
                title={t('mirror.action.capture')}
                aria-label={t('mirror.action.capture')}
              >
                <Camera size={14} strokeWidth={2} />
              </motion.button>

              {/* Switch Camera (only if multiple cameras exist) */}
              {videoDevices.length > 1 && (
                <motion.button
                  type="button"
                  className="mirror-dock-icon"
                  whileTap={{ scale: 0.91 }}
                  onClick={handleSwitchCamera}
                  title={t('mirror.action.switchCamera')}
                  aria-label={t('mirror.action.switchCamera')}
                >
                  <SwitchCamera size={14} strokeWidth={2} />
                </motion.button>
              )}

              <span className="mirror-dock-sep" aria-hidden="true" />
            </>
          )}

          {/* Close Mirror */}
          <motion.button
            type="button"
            className="mirror-dock-close"
            whileTap={{ scale: 0.91 }}
            onClick={() => {
              playRoboSound('tap', soundEnabled);
              onClose?.();
            }}
            title={`${t('common.close')} (Esc)`}
            aria-label={t('common.close')}
          >
            <X size={13} strokeWidth={2.3} />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}
