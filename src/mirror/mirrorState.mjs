/**
 * Pure domain state, optical presets, and helpers for Bedo Mirror Studio.
 * Importable in Node unit tests with zero DOM/Electron dependencies.
 */

export const MIRROR_STORAGE_KEY = 'bedo_mirror_studio_prefs_v1';

export const MIRROR_LOOKS = Object.freeze([
  {
    id: 'natural',
    labelKey: 'mirror.look.natural',
    filter: 'none',
    swatch: '#d6dae2',
  },
  {
    id: 'studio',
    labelKey: 'mirror.look.studio',
    filter: 'contrast(1.07) saturate(1.06) brightness(1.04)',
    swatch: '#e8eef8',
  },
  {
    id: 'warm',
    labelKey: 'mirror.look.warm',
    filter: 'sepia(0.14) saturate(1.12) brightness(1.03) contrast(1.03)',
    swatch: '#f5b971',
  },
  {
    id: 'mono',
    labelKey: 'mirror.look.mono',
    filter: 'grayscale(1) contrast(1.16) brightness(1.03)',
    swatch: '#9ca3af',
  },
]);

export const MIRROR_RING_LIGHTS = Object.freeze([
  {
    id: 'off',
    labelKey: 'mirror.light.off',
    color: 'transparent',
    glowAlpha: 0,
    exposureBoost: 1,
  },
  {
    id: 'warm',
    labelKey: 'mirror.light.warm',
    color: '#ffd8a8',
    glowAlpha: 0.72,
    exposureBoost: 1.07,
  },
  {
    id: 'daylight',
    labelKey: 'mirror.light.daylight',
    color: '#ffffff',
    glowAlpha: 0.82,
    exposureBoost: 1.1,
  },
  {
    id: 'cool',
    labelKey: 'mirror.light.cool',
    color: '#c8e1ff',
    glowAlpha: 0.76,
    exposureBoost: 1.08,
  },
]);

export const MIRROR_ZOOM_STEPS = Object.freeze([1, 1.35, 1.75]);

export const DEFAULT_MIRROR_PREFS = Object.freeze({
  lookId: 'natural',
  ringLightId: 'off',
  zoomIndex: 0,
  mirrored: true,
  showGrid: false,
});

export function getMirrorLook(lookId) {
  return MIRROR_LOOKS.find((item) => item.id === lookId) || MIRROR_LOOKS[0];
}

export function getNextMirrorLookId(currentLookId) {
  const idx = MIRROR_LOOKS.findIndex((item) => item.id === currentLookId);
  const nextIdx = idx === -1 ? 0 : (idx + 1) % MIRROR_LOOKS.length;
  return MIRROR_LOOKS[nextIdx].id;
}

export function getMirrorRingLight(ringLightId) {
  return MIRROR_RING_LIGHTS.find((item) => item.id === ringLightId) || MIRROR_RING_LIGHTS[0];
}

export function getNextRingLightId(currentRingLightId) {
  const idx = MIRROR_RING_LIGHTS.findIndex((item) => item.id === currentRingLightId);
  const nextIdx = idx === -1 ? 0 : (idx + 1) % MIRROR_RING_LIGHTS.length;
  return MIRROR_RING_LIGHTS[nextIdx].id;
}

export function getMirrorZoomScale(zoomIndex) {
  const safeIdx =
    Number.isInteger(zoomIndex) && zoomIndex >= 0 && zoomIndex < MIRROR_ZOOM_STEPS.length
      ? zoomIndex
      : 0;
  return MIRROR_ZOOM_STEPS[safeIdx];
}

export function getNextZoomIndex(zoomIndex) {
  const safeIdx =
    Number.isInteger(zoomIndex) && zoomIndex >= 0 && zoomIndex < MIRROR_ZOOM_STEPS.length
      ? zoomIndex
      : 0;
  return (safeIdx + 1) % MIRROR_ZOOM_STEPS.length;
}

export function formatZoomLabel(zoomIndex) {
  const scale = getMirrorZoomScale(zoomIndex);
  return Number.isInteger(scale) ? `${scale}×` : `${scale.toFixed(1)}×`;
}

/**
 * Combines selected Look profile with subtle Ring Light exposure lift.
 */
export function buildMirrorVideoFilter({ lookId = 'natural', ringLightId = 'off' } = {}) {
  const look = getMirrorLook(lookId);
  const light = getMirrorRingLight(ringLightId);
  const parts = [];

  if (look.filter && look.filter !== 'none') {
    parts.push(look.filter);
  }
  if (light.exposureBoost && light.exposureBoost !== 1) {
    parts.push(`brightness(${light.exposureBoost})`);
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function buildMirrorVideoTransform({ mirrored = true, zoomIndex = 0 } = {}) {
  const scale = getMirrorZoomScale(zoomIndex);
  const xScale = mirrored ? -scale : scale;
  return `scale(${xScale}, ${scale})`;
}

/**
 * Classifies MediaDevices.getUserMedia errors into user-friendly reason codes.
 */
export function classifyCameraError(error) {
  const name = String(error?.name || '').trim();
  const message = String(error?.message || '').toLowerCase();

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || message.includes('permission')) {
    return 'permission-denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || message.includes('not found')) {
    return 'no-device';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || message.includes('in use') || message.includes('busy')) {
    return 'in-use';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'overconstrained';
  }
  return 'unavailable';
}

export function sanitizeMirrorPrefs(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MIRROR_PREFS };
  }
  const look = getMirrorLook(raw.lookId);
  const light = getMirrorRingLight(raw.ringLightId);
  const zoomIndex =
    Number.isInteger(raw.zoomIndex) && raw.zoomIndex >= 0 && raw.zoomIndex < MIRROR_ZOOM_STEPS.length
      ? raw.zoomIndex
      : DEFAULT_MIRROR_PREFS.zoomIndex;

  return {
    lookId: look.id,
    ringLightId: light.id,
    zoomIndex,
    mirrored: typeof raw.mirrored === 'boolean' ? raw.mirrored : DEFAULT_MIRROR_PREFS.mirrored,
    showGrid: typeof raw.showGrid === 'boolean' ? raw.showGrid : DEFAULT_MIRROR_PREFS.showGrid,
  };
}
