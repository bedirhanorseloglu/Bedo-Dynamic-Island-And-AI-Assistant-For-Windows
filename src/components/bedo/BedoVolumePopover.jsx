import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';

const IPC_THROTTLE_MS = 45;
const ECHO_SETTLE_MS = 220;

/**
 * Vertical Apple Control Center–style volume popover anchored directly beneath
 * the speaker icon. Uses local optimistic state + throttled IPC so delayed
 * backend `speaker_state` echoes never bounce or jitter the bar while dragging.
 */
export default function BedoVolumePopover({
  speakerVolume = 1,
  speakerMuted = false,
  langCode = 'tr',
  onSpeakerVolumeChange,
  onToggleSpeakerMute,
}) {
  const trackRef = useRef(null);
  const draggingRef = useRef(false);
  const lastIpcRef = useRef(0);
  const pendingVolRef = useRef(null);
  const throttleTimerRef = useRef(null);
  const settleTimerRef = useRef(null);

  const [dragging, setDragging] = useState(false);
  const [draftVol, setDraftVol] = useState(null);

  useEffect(() => () => {
    if (throttleTimerRef.current) clearTimeout(throttleTimerRef.current);
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
  }, []);

  const propVol = Math.max(
    0,
    Math.min(1, Number.isFinite(Number(speakerVolume)) ? Number(speakerVolume) : 1)
  );
  const isLocalActive = draftVol !== null;
  const displayVol = isLocalActive ? draftVol : propVol;
  const effectiveMuted = isLocalActive ? displayVol <= 0.001 : Boolean(speakerMuted || propVol <= 0.001);
  const volPct = effectiveMuted ? 0 : Math.round(displayVol * 100);

  const commitVolumeToBackend = useCallback(
    (vol) => {
      lastIpcRef.current = performance.now();
      pendingVolRef.current = null;
      if (vol > 0 && speakerMuted) onToggleSpeakerMute?.(false);
      if (vol === 0 && !speakerMuted) onToggleSpeakerMute?.(true);
      onSpeakerVolumeChange?.(vol);
    },
    [speakerMuted, onSpeakerVolumeChange, onToggleSpeakerMute]
  );

  const scheduleSettle = useCallback(() => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      if (!draggingRef.current) {
        setDraftVol(null);
      }
    }, ECHO_SETTLE_MS);
  }, []);

  const applyVolume = useCallback(
    (nextVol, { immediate = false } = {}) => {
      const clamped = Math.max(0, Math.min(1, Math.round(nextVol * 100) / 100));
      setDraftVol(clamped);

      const elapsed = performance.now() - lastIpcRef.current;
      if (immediate || elapsed >= IPC_THROTTLE_MS) {
        if (throttleTimerRef.current) {
          clearTimeout(throttleTimerRef.current);
          throttleTimerRef.current = null;
        }
        commitVolumeToBackend(clamped);
      } else {
        pendingVolRef.current = clamped;
        if (!throttleTimerRef.current) {
          throttleTimerRef.current = setTimeout(() => {
            throttleTimerRef.current = null;
            if (pendingVolRef.current !== null) {
              commitVolumeToBackend(pendingVolRef.current);
            }
          }, IPC_THROTTLE_MS - elapsed);
        }
      }

      if (!draggingRef.current) {
        scheduleSettle();
      }
    },
    [commitVolumeToBackend, scheduleSettle]
  );

  const updateFromClientY = useCallback(
    (clientY, immediate = false) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0) return;
      const ratio = (rect.bottom - clientY) / rect.height;
      applyVolume(ratio, { immediate });
    },
    [applyVolume]
  );

  const handlePointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    draggingRef.current = true;
    setDragging(true);
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    updateFromClientY(e.clientY, true);
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    updateFromClientY(e.clientY, false);
  };

  const handlePointerUp = (e) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      e.currentTarget.blur?.();
    } catch {}
    if (pendingVolRef.current !== null) {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      commitVolumeToBackend(pendingVolRef.current);
    }
    scheduleSettle();
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.05 : -0.05;
    const base = effectiveMuted ? 0 : displayVol;
    const next = Math.max(0, Math.min(1, Math.round((base + step) * 20) / 20));
    applyVolume(next, { immediate: true });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      applyVolume((effectiveMuted ? 0 : displayVol) + 0.05, { immediate: true });
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      applyVolume((effectiveMuted ? 0 : displayVol) - 0.05, { immediate: true });
    }
  };

  return (
    <div
      className={`bedo-v2-speaker-wrap ${dragging ? 'is-dragging' : ''}`}
      onWheel={handleWheel}
    >
      <button
        type="button"
        className={`bedo-v2-ctrl-btn ${effectiveMuted ? 'is-danger' : ''}`}
        onClick={() => {
          setDraftVol(null);
          if (effectiveMuted && propVol <= 0.001) {
            onSpeakerVolumeChange?.(0.7);
            onToggleSpeakerMute?.(false);
          } else {
            onToggleSpeakerMute?.(!speakerMuted);
          }
        }}
        aria-label={
          effectiveMuted
            ? (langCode === 'tr' ? 'Bedo Sesini Aç' : 'Unmute Bedo Voice')
            : (langCode === 'tr' ? `Bedo Sesi: %${volPct}` : `Bedo Voice: ${volPct}%`)
        }
        data-no-tooltip="true"
      >
        {effectiveMuted ? (
          <VolumeX size={13} />
        ) : displayVol < 0.5 ? (
          <Volume1 size={13} />
        ) : (
          <Volume2 size={13} />
        )}
      </button>

      <div
        className="bedo-v2-speaker-popover is-vertical"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          ref={trackRef}
          className="bedo-vol-vtrack"
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={langCode === 'tr' ? 'Bedo Ses Düzeyi' : 'Bedo Voice Volume'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={volPct}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
        >
          <span className="bedo-vol-vrail">
            <span
              className="bedo-vol-vfill"
              style={{ transform: `scaleY(${volPct / 100})` }}
            />
          </span>
        </div>
        <span className="bedo-vol-vpct">{volPct}</span>
      </div>
    </div>
  );
}
