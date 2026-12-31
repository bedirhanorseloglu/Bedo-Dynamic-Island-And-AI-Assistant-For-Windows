import React, { useState, useEffect, useRef } from 'react';
import { Terminal } from 'lucide-react';
import './components/island/agent-activity.css';
import { playRoboSound } from './sounds';
import { resolveEffectiveOutfit } from './wardrobe/holidayCatalog.mjs';
import {
  RoboIslandDome,
  RoboIslandAccessory,
  getOutfitIdleHeightMode,
} from './components/wardrobe/OutfitVector.jsx';
import './components/wardrobe/robo-headwear.css';

// Shared blink coordinator so all visible RoboEyes instances blink in unison.
const blinkSubscribers = new Set();
let sharedBlinkTimer = null;
let sharedBlinkResetTimer = null;

function scheduleSharedBlink() {
  if (sharedBlinkTimer || blinkSubscribers.size === 0) return;
  sharedBlinkTimer = setTimeout(() => {
    sharedBlinkTimer = null;
    blinkSubscribers.forEach((cb) => cb(true));
    clearTimeout(sharedBlinkResetTimer);
    sharedBlinkResetTimer = setTimeout(() => {
      blinkSubscribers.forEach((cb) => cb(false));
      scheduleSharedBlink();
    }, 150);
  }, 3600 + Math.random() * 2200);
}

function subscribeBlink(cb) {
  blinkSubscribers.add(cb);
  scheduleSharedBlink();
  return () => {
    blinkSubscribers.delete(cb);
    if (blinkSubscribers.size === 0) {
      clearTimeout(sharedBlinkTimer);
      clearTimeout(sharedBlinkResetTimer);
      sharedBlinkTimer = null;
      sharedBlinkResetTimer = null;
    }
  };
}

export default function RoboEyes({ mood = 'normal', reaction = null, active = true, agentBusy = false, trackCursor = true, blinkingEnabled = true, outfit = 'None', seasonalOutfits = false, countryCode = 'AUTO', onPoke, size = 'normal', micLevel = 0, showMouth = false, batteryPercent, batteryCharging = false, unreadNotificationCount = 0, pendingAgendaCount = 0, forcedLook = null, demoEyeState = null }) {
  const [blink, setBlink] = useState(false);
  const [wakePhase, setWakePhase] = useState('closed'); // 'closed' | 'flutter' | 'look-left' | 'look-right' | 'happy' | 'done'
  const [lookOffset, setLookOffset] = useState({ x: 0, y: 0 });
  const [pokeCount, setPokeCount] = useState(0);
  const [isDizzy, setIsDizzy] = useState(false);
  const [pokeAction, setPokeAction] = useState('');
  const containerRef = useRef(null);
  const blinkTimerRef = useRef(null);
  const pokeTimerRef = useRef(null);
  const dizzyTimerRef = useRef(null);
  const lastLookUpdateRef = useRef(0);
  const hasWokenRef = useRef(false);

  // Smoothly open eyes once when a visible Robo instance first becomes active.
  useEffect(() => {
    if (!active || hasWokenRef.current) return undefined;
    const t = setTimeout(() => {
      setWakePhase('done');
      hasWokenRef.current = true;
    }, 260);
    return () => clearTimeout(t);
  }, [active]);

  useEffect(() => () => {
    clearTimeout(pokeTimerRef.current);
    clearTimeout(dizzyTimerRef.current);
  }, []);

  // Subscribe to the shared blink coordinator so all visible Robo instances blink together.
  useEffect(() => {
    if (!active || !blinkingEnabled || mood === 'music' || mood === 'dnd-sleep') {
      setBlink(false);
      return undefined;
    }
    return subscribeBlink(setBlink);
  }, [active, blinkingEnabled, mood]);

  // Subtle eye tracking toward cursor (disabled in idle or when forcedLook overrides gaze)
  useEffect(() => {
    if (!active || !trackCursor || forcedLook) return undefined;
    let cachedCenter = null;
    let ro = null;

    const updateCenter = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cachedCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    };

    const rafId = requestAnimationFrame(updateCenter);
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(updateCenter);
      ro.observe(containerRef.current);
    }

    const handleMove = (e) => {
      const now = performance.now();
      if (now - lastLookUpdateRef.current < 50) return;
      lastLookUpdateRef.current = now;
      if (!cachedCenter) updateCenter();
      if (!cachedCenter) return;
      const dx = Math.max(-3.5, Math.min(3.5, (e.clientX - cachedCenter.x) / 70));
      const dy = Math.max(-2.5, Math.min(2.5, (e.clientY - cachedCenter.y) / 70));
      setLookOffset((current) =>
        Math.abs(current.x - dx) < 0.35 && Math.abs(current.y - dy) < 0.35
          ? current
          : { x: dx, y: dy }
      );
    };
    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('mousemove', handleMove);
    };
  }, [active, trackCursor, forcedLook]);

  const handleClick = (e) => {
    e.stopPropagation();
    const next = pokeCount + 1;
    setPokeCount(next);
    setPokeAction(next % 2 === 0 ? 'poke-dance' : 'poke-boop');
    clearTimeout(pokeTimerRef.current);
    pokeTimerRef.current = setTimeout(() => setPokeAction(''), 900);
    if (next >= 4) {
      setIsDizzy(true);
      playRoboSound('dizzy', true);
      clearTimeout(dizzyTimerRef.current);
      dizzyTimerRef.current = setTimeout(() => {
        setIsDizzy(false);
        setPokeCount(0);
      }, 3500);
    } else {
      playRoboSound('wink', true);
    }
    if (onPoke) onPoke(next >= 4 ? 'dizzy' : 'wink');
  };

  const normalizedMood = String(mood || 'normal')
    .toLowerCase()
    .replace(/\s+/g, '');

  const activeMood = isDizzy
    ? 'dizzy'
    : normalizedMood === 'music'
    ? 'music'
    : wakePhase !== 'done'
    ? `wake-${wakePhase}`
    : normalizedMood;
  const activeReaction = isDizzy ? '' : pokeAction || (active ? reaction?.name || '' : '');

  const scale = size === 'mini' ? 0.58 : size === 'large' ? 1.6 : size === 'small' ? 0.82 : 1;

  const hasForcedLook = Boolean(
    forcedLook && Number.isFinite(forcedLook.x) && Number.isFinite(forcedLook.y)
  );
  const clampedForcedX = hasForcedLook ? Math.max(-5, Math.min(5, forcedLook.x)) : 0;
  const clampedForcedY = hasForcedLook ? Math.max(-3.5, Math.min(3.5, forcedLook.y)) : 0;

  const wakeShiftX =
    wakePhase === 'look-left'
      ? -3.5
      : wakePhase === 'look-right'
      ? 3.5
      : hasForcedLook
      ? clampedForcedX
      : lookOffset.x;
  const wakeShiftY =
    wakePhase === 'closed' ? 1.5 : hasForcedLook ? clampedForcedY : lookOffset.y;

  const isHeartEyes = activeMood === 'inlove' || activeMood === 'love';
  const isLowBattery = !batteryCharging && Number.isFinite(batteryPercent) && batteryPercent <= 20;
  const isFocus = activeMood === 'focus-arc' || activeMood === 'focus';
  const isDndSleep = activeMood === 'dnd-sleep';
  const effectiveOutfit = resolveEffectiveOutfit(outfit, seasonalOutfits, countryCode);
  const idleHeightMode = getOutfitIdleHeightMode(effectiveOutfit);
  const isTurbo = activeMood === 'turbo';
  const isThinking = activeMood === 'thinking' || activeReaction === 'thinking';
  const isSpeaking = activeMood === 'speaking' || activeReaction === 'speaking';
  const isBellAlert = activeReaction === 'notification';
  const hasUnread = unreadNotificationCount > 0;
  const hasPendingAgenda = pendingAgendaCount > 0;

  const effectiveCharging = demoEyeState ? demoEyeState === 'charging' : batteryCharging;
  const effectiveLowBattery = demoEyeState ? demoEyeState === 'low-battery' : isLowBattery;
  const effectiveUnread = demoEyeState ? demoEyeState === 'unread' : hasUnread;
  const effectivePendingAgenda = demoEyeState ? demoEyeState === 'agenda' : hasPendingAgenda;

  const statusHints = [];
  if (effectiveCharging) statusHints.push('Şarj oluyor');
  if (hasUnread) statusHints.push(`${unreadNotificationCount} açılmamış bildirim`);
  if (hasPendingAgenda) statusHints.push(`${pendingAgendaCount} bekleyen ajanda`);
  const roboTitle = statusHints.length ? `Bedo · ${statusHints.join(' · ')}` : 'Bedo';

  return (
    <div
      ref={containerRef}
      className={`robo-eyes-wrap ${activeMood} ${activeReaction ? `reaction-${activeReaction}` : ''} ${!active ? 'is-inactive' : ''} ${effectiveCharging ? 'is-charging' : ''} ${effectiveLowBattery ? 'is-low-battery' : ''} ${effectiveUnread ? 'has-unread' : ''} ${effectivePendingAgenda ? 'has-pending-agenda' : ''} idle-outfit-${idleHeightMode}`}
      onClick={handleClick}
      title={roboTitle}
      style={{
        transform: `scale(${scale}) translate(${wakeShiftX}px, ${wakeShiftY}px)`,
        transition: hasForcedLook ? 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
      }}
    >
      <span className="robo-mood-spark" aria-hidden="true" />
      <RoboIslandDome />
      <RoboIslandAccessory outfit={effectiveOutfit} isFocus={isFocus} />
      {isFocus && (
        <span className="robo-prop-focus-visor" aria-hidden="true" />
      )}
      {isDndSleep && (
        <span className="robo-prop-sleep" aria-hidden="true">zZ</span>
      )}
      {active && agentBusy && !isThinking && !isDndSleep && (
        <Terminal className="agent-activity" size={10} strokeWidth={3} aria-hidden="true" />
      )}
      {isThinking && (
        <span className="robo-prop-thinking" aria-hidden="true">
          <i /><i /><i />
        </span>
      )}
      {isHeartEyes ? (
        <>
          <span className="robo-heart-eye left">♥</span>
          <span className="robo-heart-eye right">♥</span>
        </>
      ) : (
        <>
          <span className={`robo-eye left ${blink ? 'blinking' : ''} ${activeMood}`} />
          <span className={`robo-eye right ${blink ? 'blinking' : ''} ${activeMood}`} />
        </>
      )}
      {showMouth && isSpeaking && (
        <span className="robo-talking-mouth" aria-hidden="true">
          <span className="robo-talking-mouth-inner" />
        </span>
      )}
    </div>
  );
}
