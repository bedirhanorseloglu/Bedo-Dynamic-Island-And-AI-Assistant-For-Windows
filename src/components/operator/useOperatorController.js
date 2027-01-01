import { livePresentation } from '../../operator/livePresentation.mjs';
import { useEffect, useRef, useState } from 'react';
import {
  createInitialOperatorStatus,
  getDynamicOperatorWidth,
  isOperatorActive,
  reduceOperatorStatus,
} from '../../operator/operatorState.mjs';

export function useOperatorState() {
  const [operatorState, setOperatorState] = useState(() => createInitialOperatorStatus());
  const operatorStateRef = useRef(operatorState);
  operatorStateRef.current = operatorState;
  const operatorActive = isOperatorActive(operatorState);
  const dynamicOperatorWidth = getDynamicOperatorWidth(operatorState);

  return {
    operatorState,
    setOperatorState,
    operatorStateRef,
    operatorActive,
    dynamicOperatorWidth,
    dynamicOperatorHeight: livePresentation(operatorState).height,
  };
}

export function useOperatorSync({
  operatorStateRef,
  setOperatorState,
  langCode,
  triggerRoboReaction,
  resolvedCollapsedModeRef,
  islandModeRef,
  setIslandMode,
  setShowMenu,
  setNotificationHistoryOpen,
  setIslandOverlay,
  setBedoUserTranscript,
  setRoboReply,
  setRoboReplyProvider,
  setRoboLoading,
  setRoboMood,
  setJobsToday,
  playRoboSound,
  islandSettingsRef,
  setVoiceSteerActive,
}) {
  const handlersRef = useRef(null);
  const terminalDwellTimerRef = useRef(null);
  handlersRef.current = {
    operatorStateRef,
    setOperatorState,
    langCode,
    triggerRoboReaction,
    resolvedCollapsedModeRef,
    islandModeRef,
    setIslandMode,
    setShowMenu,
    setNotificationHistoryOpen,
    setIslandOverlay,
    setBedoUserTranscript,
    setRoboReply,
    setRoboReplyProvider,
    setRoboLoading,
    setRoboMood,
    setJobsToday,
    playRoboSound,
    islandSettingsRef,
    setVoiceSteerActive,
  };

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.twocode : undefined;
    if (!api) return undefined;
    let mounted = true;

    const clearTerminalDwell = () => {
      if (terminalDwellTimerRef.current) {
        clearTimeout(terminalDwellTimerRef.current);
        terminalDwellTimerRef.current = null;
      }
    };

    const collapseOperatorLive = (h) => {
      clearTerminalDwell();
      if (h.islandModeRef.current === 'operator-live') {
        const nextMode = h.resolvedCollapsedModeRef.current || 'idle';
        h.islandModeRef.current = nextMode;
        h.setIslandMode(nextMode);
      }
    };

    const scheduleCollapseOperatorLive = (h, delayMs) => {
      clearTerminalDwell();
      if (delayMs <= 0) {
        collapseOperatorLive(h);
        return;
      }
      terminalDwellTimerRef.current = setTimeout(() => {
        terminalDwellTimerRef.current = null;
        if (!mounted) return;
        collapseOperatorLive(handlersRef.current);
      }, delayMs);
    };

    const enterOperatorLive = (h) => {
      clearTerminalDwell();
      h.setShowMenu(false);
      h.setNotificationHistoryOpen(false);
      h.setIslandOverlay(null);
      h.islandModeRef.current = 'operator-live';
      h.setIslandMode('operator-live');
    };

    if (typeof api.operatorGetStatus === 'function') {
      Promise.resolve(api.operatorGetStatus())
        .then((status) => {
          if (!mounted || !status) return;
          const h = handlersRef.current;
          h.setOperatorState((prev) =>
            reduceOperatorStatus(prev, { type: 'status_sync', status })
          );
          if (isOperatorActive(status)) {
            enterOperatorLive(h);
          }
        })
        .catch(() => {});
    }

    const unsubStatus = api.onOperatorStatus?.((status) => {
      if (!mounted || !status) return;
      const h = handlersRef.current;
      h.setOperatorState((prev) =>
        reduceOperatorStatus(prev, { type: 'status_sync', status })
      );
      if (
        isOperatorActive(status) &&
        h.islandModeRef.current !== 'operator-live' &&
        h.islandModeRef.current !== 'expanded'
      ) {
        enterOperatorLive(h);
      }
    });

    const unsubEvent = api.onOperatorEvent?.((ev) => {
      if (!mounted || !ev || typeof ev !== 'object') return;
      const h = handlersRef.current;
      h.setOperatorState((prev) => reduceOperatorStatus(prev, ev));

      if (ev.type === 'task_started') {
        enterOperatorLive(h);
      } else if (ev.type === 'approval_request') {
        if (h.islandModeRef.current !== 'expanded') {
          enterOperatorLive(h);
        }
        h.playRoboSound(
          'curious',
          h.islandSettingsRef.current?.soundEffects !== false
        );
      } else if (ev.type === 'task_steered') {
        h.setVoiceSteerActive?.(false);
        const cleanSteer = String(ev.text || '').trim();
        if (cleanSteer) {
          h.setBedoUserTranscript(cleanSteer);
        }
      } else if (
        ev.type === 'task_completed' ||
        ev.type === 'task_stopped' ||
        ev.type === 'task_error'
      ) {
        h.setVoiceSteerActive?.(false);
        const isTr = h.langCode === 'tr';
        const goalText = String(
          ev.goal || h.operatorStateRef.current?.goal || ''
        ).trim();
        const resultText =
          ev.type === 'task_completed'
            ? String(ev.summary || '').trim() ||
              (isTr ? 'Görev tamamlandı.' : 'Task completed.')
            : ev.type === 'task_error'
              ? String(ev.error || '').trim() ||
                (isTr ? 'Görev yürütülemedi.' : 'Operator task failed.')
              : String(ev.reason || '').trim() ||
                (isTr ? 'Görev durduruldu.' : 'Task stopped.');

        if (goalText) h.setBedoUserTranscript(goalText);
        h.setRoboReply(resultText);
        h.setRoboReplyProvider('Bedo Operator');
        h.setRoboLoading(false);

        if (ev.type === 'task_completed') {
          h.setRoboMood('happy');
          h.triggerRoboReaction('success', 3, 1450);
          h.playRoboSound(
            'happy',
            h.islandSettingsRef.current?.soundEffects !== false
          );
          h.setJobsToday((j) => j + 1);
        } else if (ev.type === 'task_error') {
          h.setRoboMood('sad');
          h.triggerRoboReaction('error', 3, 1450);
          h.playRoboSound(
            'sad',
            h.islandSettingsRef.current?.soundEffects !== false
          );
        } else {
          h.setRoboMood('normal');
        }

        const dwellMs =
          ev.type === 'task_error'
            ? 4500
            : ev.type === 'task_completed'
              ? 2200
              : 1200;
        scheduleCollapseOperatorLive(h, dwellMs);
      }
    });

    return () => {
      mounted = false;
      clearTerminalDwell();
      if (typeof unsubStatus === 'function') unsubStatus();
      if (typeof unsubEvent === 'function') unsubEvent();
    };
  }, []);
}

export async function startOperatorTask({
  goal,
  referenceImageDataUrl,
  provider,
  language,
  source,
  api = typeof window !== 'undefined' ? window.twocode : undefined,
  pauseBedoVoice = true,
  setRoboQuestion,
  setPendingBuddyImage,
  setBedoUserTranscript,
  setRoboReply,
  setRoboReplyProvider,
  setRoboLoading,
  setShowMenu,
  setNotificationHistoryOpen,
  setIslandOverlay,
  islandModeRef,
  setIslandMode,
  resolvedCollapsedModeRef,
  setRoboMood,
}) {
  const previousIslandMode = islandModeRef?.current || 'idle';
  setRoboQuestion?.('');
  if (referenceImageDataUrl) {
    setPendingBuddyImage?.(null);
  }
  setBedoUserTranscript?.(
    goal || (language === 'tr' ? 'Ekran görüntüsüyle görev' : 'Task with screenshot')
  );
  setRoboReply?.(null);
  setRoboLoading?.(false);
  setShowMenu?.(false);
  setNotificationHistoryOpen?.(false);
  setIslandOverlay?.(null);

  if (pauseBedoVoice && typeof api?.bedoSetPaused === 'function') {
    Promise.resolve(api.bedoSetPaused(true)).catch(() => {});
  }

  if (islandModeRef) {
    islandModeRef.current = 'operator-live';
  }
  setIslandMode?.('operator-live');

  const fallbackErr =
    language === 'tr'
      ? 'Bedo Operator başlatılamadı.'
      : 'Could not start Bedo Operator.';

  let opRes = null;
  let caughtErr = null;
  try {
    if (typeof api?.operatorStartTask === 'function') {
      opRes = await api.operatorStartTask({
        goal,
        ...(referenceImageDataUrl ? { referenceImageDataUrl } : {}),
        provider,
        language,
        source,
      });
    }
  } catch (err) {
    caughtErr = err;
  }

  if (caughtErr || !opRes || opRes.ok === false) {
    const errText =
      caughtErr?.message || opRes?.error || fallbackErr;
    setRoboMood?.('sad');
    setRoboReply?.(errText);
    setRoboReplyProvider?.('Bedo Operator');
    if (!opRes?.busy && (!islandModeRef || islandModeRef.current === 'operator-live')) {
      const nextMode =
        previousIslandMode === 'expanded'
          ? 'expanded'
          : (resolvedCollapsedModeRef?.current || 'idle');
      if (islandModeRef) {
        islandModeRef.current = nextMode;
      }
      setIslandMode?.(nextMode);
    }
    return opRes || { ok: false, error: errText };
  }

  return opRes;
}

export async function steerOperatorTask({
  taskId,
  text,
  referenceImageDataUrl,
  provider,
  language,
  source = 'ui_steer',
  api = typeof window !== 'undefined' ? window.twocode : undefined,
  setRoboQuestion,
  setPendingBuddyImage,
  setBedoUserTranscript,
  setRoboReply,
  setRoboReplyProvider,
  setRoboMood,
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText && !referenceImageDataUrl) {
    return { ok: false };
  }

  setRoboQuestion?.('');
  if (referenceImageDataUrl) {
    setPendingBuddyImage?.(null);
  }
  if (cleanText) {
    setBedoUserTranscript?.(cleanText);
  }

  let res = null;
  try {
    if (typeof api?.operatorSteerTask === 'function') {
      res = await api.operatorSteerTask({
        ...(taskId ? { taskId } : {}),
        text: cleanText,
        ...(referenceImageDataUrl ? { referenceImageDataUrl } : {}),
        provider,
        language,
        source,
      });
    } else if (typeof api?.operatorStartTask === 'function') {
      res = await api.operatorStartTask({
        goal: cleanText,
        ...(referenceImageDataUrl ? { referenceImageDataUrl } : {}),
        provider,
        language,
        source,
      });
    }
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }

  if (!res || res.ok === false) {
    const errText =
      res?.error ||
      (language === 'tr' ? 'Yönlendirme iletilemedi.' : 'Could not steer task.');
    setRoboMood?.('sad');
    setRoboReply?.(errText);
    setRoboReplyProvider?.('Bedo Operator');
  }
  return res;
}
