import React, { useEffect, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { resolveHudWheelStep } from '../../hud/hudWheelControl.mjs';
import {
  clampVolumePercent,
  createVolumeCommitScheduler,
  resolveVolumeIconLevel,
  resolveVolumeKeyboardStep,
  resolveVolumePercentFromPointer,
} from '../../volume/volumeControl.mjs';
import './volume-slider.css';

const ICON_DRAG_THRESHOLD_PX = 4;
const COMMIT_INTERVAL_MS = 28;

/**
 * Apple Control Center style horizontal pill volume slider.
 * Supports pointer-captured scrubbing, icon-zone click-to-mute, wheel/trackpad scrolling, and keyboard control.
 */
export default function ControlCenterVolumeSlider({
  volumePercent = 0,
  isMuted = false,
  onVolumeChange,
  onVolumeCommit,
  onToggleMute,
  onDragStateChange,
  ariaLabel = 'System volume',
  muteLabel = 'Mute',
  unmuteLabel = 'Unmute',
  mutedText = 'Muted',
}) {
  const trackRef = useRef(null);
  const wheelAccumRef = useRef(0);
  const onVolumeCommitRef = useRef(onVolumeCommit);
  onVolumeCommitRef.current = onVolumeCommit;

  const dragRef = useRef({
    active: false,
    pointerId: null,
    startedOnIcon: false,
    startX: 0,
    moved: false,
  });

  const [isDragging, setIsDragging] = useState(false);

  const schedulerRef = useRef(null);
  if (!schedulerRef.current) {
    schedulerRef.current = createVolumeCommitScheduler({
      commit: (pct) => onVolumeCommitRef.current?.(pct),
      intervalMs: COMMIT_INTERVAL_MS,
    });
  }

  useEffect(() => {
    const scheduler = schedulerRef.current;
    return () => {
      scheduler?.cancel();
      if (dragRef.current.active) {
        dragRef.current.active = false;
        onDragStateChange?.(false);
      }
    };
  }, [onDragStateChange]);

  const safeVolume = clampVolumePercent(volumePercent);
  const effectivePercent = isMuted ? 0 : safeVolume;
  const iconLevel = resolveVolumeIconLevel({ volumePercent: safeVolume, isMuted });
  const isEffectivelyMuted = iconLevel === 'muted';

  const applyPointerPosition = (clientX) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = resolveVolumePercentFromPointer({
      clientX,
      rectLeft: rect.left,
      rectWidth: rect.width,
    });
    onVolumeChange?.(pct);
    schedulerRef.current?.schedule(pct);
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();

    const startedOnIcon = Boolean(e.target?.closest?.('[data-volume-mute-zone="true"]'));
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startedOnIcon,
      startX: e.clientX,
      moved: false,
    };

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}

    if (!startedOnIcon) {
      dragRef.current.moved = true;
      setIsDragging(true);
      onDragStateChange?.(true);
      applyPointerPosition(e.clientX);
    }
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    if (drag.startedOnIcon && !drag.moved) {
      if (Math.abs(e.clientX - drag.startX) < ICON_DRAG_THRESHOLD_PX) {
        return;
      }
      drag.moved = true;
      setIsDragging(true);
      onDragStateChange?.(true);
    }

    applyPointerPosition(e.clientX);
  };

  const finishPointer = (e, cancelled) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      }
    } catch {}

    const wasIconTap = drag.startedOnIcon && !drag.moved && !cancelled;
    const wasDragging = drag.moved;

    dragRef.current = {
      active: false,
      pointerId: null,
      startedOnIcon: false,
      startX: 0,
      moved: false,
    };

    if (wasIconTap) {
      schedulerRef.current?.cancel();
      onToggleMute?.();
      return;
    }

    if (wasDragging) {
      setIsDragging(false);
      schedulerRef.current?.flush();
      onDragStateChange?.(false);
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    e.stopPropagation();

    const res = resolveHudWheelStep({
      type: 'volume',
      currentValue: safeVolume,
      muted: isMuted,
      deltaY: e.deltaY,
      deltaX: e.deltaX,
      shiftKey: e.shiftKey,
      accumulator: wheelAccumRef.current,
    });
    wheelAccumRef.current = res.nextAccumulator;
    if (!res.changed) return;

    onVolumeChange?.(res.nextValue);
    onVolumeCommit?.(res.nextValue);
  };

  const handleKeyDown = (e) => {
    const step = resolveVolumeKeyboardStep({
      key: e.key,
      volumePercent: safeVolume,
      isMuted,
      shiftKey: e.shiftKey,
    });
    if (!step.handled) return;

    e.preventDefault();
    e.stopPropagation();

    if (step.mode === 'toggle-mute') {
      onToggleMute?.();
      return;
    }

    onVolumeChange?.(step.nextVolume);
    onVolumeCommit?.(step.nextVolume);
  };

  const SpeakerIcon =
    iconLevel === 'muted' ? VolumeX : iconLevel === 'low' ? Volume1 : Volume2;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={effectivePercent}
      aria-valuetext={isEffectivelyMuted ? mutedText : `${effectivePercent}%`}
      className={`cc-volume-slider ${isDragging ? 'is-dragging' : ''} ${
        isEffectivelyMuted ? 'is-muted' : ''
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
    >
      <div
        className="cc-volume-fill"
        style={{ width: `${effectivePercent}%` }}
        aria-hidden="true"
      />
      <span
        className="cc-volume-icon-zone"
        data-volume-mute-zone="true"
        title={isEffectivelyMuted ? unmuteLabel : muteLabel}
        aria-hidden="true"
      >
        <SpeakerIcon size={16} strokeWidth={2.2} />
      </span>
      <span className="cc-volume-readout" aria-hidden="true">
        {isEffectivelyMuted ? mutedText : `${effectivePercent}%`}
      </span>
    </div>
  );
}
