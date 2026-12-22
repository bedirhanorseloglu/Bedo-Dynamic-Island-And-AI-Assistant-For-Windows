import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, MessageSquare, Mic, Square, X } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark.jsx';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { extractImageFromClipboard } from '../../operator/imageAttachment.mjs';
import './operator.css';

function interpolate(template, vars) {
  if (!vars || typeof template !== 'string') return template;
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return out;
}

function translate(t, key, fallback, vars) {
  if (typeof t === 'function') {
    const resolved = t(key, vars);
    if (resolved && resolved !== key) {
      return resolved;
    }
  }
  return interpolate(fallback, vars);
}

export default function OperatorLiveStrip({
  operatorState,
  settings,
  t,
  voiceSteerActive = false,
  onApprove,
  onReject,
  onStop,
  onSteer,
  onToggleSteeringOpen,
  onToggleVoiceSteer,
  onExpandToBedo,
}) {
  const state = operatorState?.state || 'running';
  const stepIndex = Number(operatorState?.stepIndex || 0);
  const stepLabel = String(operatorState?.stepLabel || '').trim();
  const goal = String(operatorState?.goal || '').trim();
  const pendingApproval = operatorState?.pendingApproval || null;
  const strategy = operatorState?.strategy || null;
  const steeringOpen = Boolean(operatorState?.steeringOpen);

  const [steerDraft, setSteerDraft] = useState('');
  const [steerImage, setSteerImage] = useState(null);
  const [resolvingApprovalId, setResolvingApprovalId] = useState(null);
  const steerInputRef = useRef(null);

  useEffect(() => {
    if (!pendingApproval?.approvalId || pendingApproval.approvalId !== resolvingApprovalId) {
      setResolvingApprovalId(null);
    }
  }, [pendingApproval?.approvalId]);

  const isApproval = Boolean(pendingApproval) || state === 'awaiting_approval';
  const isStopping = state === 'stopping';
  const isError = state === 'error';
  const isCompleted = state === 'completed';
  const canInteractLive = !isStopping && !isError && !isCompleted;

  useEffect(() => {
    if (steeringOpen && canInteractLive) {
      const timer = setTimeout(() => {
        steerInputRef.current?.focus?.();
      }, 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [steeringOpen, canInteractLive]);

  useEffect(() => {
    if (!canInteractLive && (steerDraft || steerImage)) {
      setSteerDraft('');
      setSteerImage(null);
    }
  }, [canInteractLive, steerDraft, steerImage]);

  const resolvedAppearance = resolveRoboAppearance(settings);
  const rawLang = String(settings?.language || 'tr').trim().toLowerCase();
  const isTr =
    !rawLang ||
    rawLang.startsWith('tr') ||
    rawLang.startsWith('tü') ||
    rawLang.startsWith('tu') ||
    rawLang.includes('türk') ||
    rawLang.includes('turk');

  const approveLabel = translate(t, 'operator.approve', isTr ? 'Onayla' : 'Approve');
  const rejectLabel = translate(t, 'operator.reject', isTr ? 'Reddet' : 'Reject');
  const stopTitle = translate(t, 'operator.stopHint', isTr ? 'Durdur (Esc)' : 'Stop (Esc)');
  const steerHint = translate(t, 'operator.steerHint', isTr ? 'Ajana yaz veya yönlendir' : 'Type to steer agent');
  const steerPlaceholder = translate(
    t,
    'operator.steerPlaceholder',
    isTr ? 'Ajana ek talimat yaz veya görsel yapıştır...' : 'Steer agent or paste screenshot...'
  );
  const voiceSteerTitle = translate(
    t,
    'operator.voiceSteerHint',
    isTr ? 'Sesle yönlendir' : 'Steer by voice'
  );
  const expandTitle = translate(
    t,
    'operator.expandBedoHint',
    isTr ? 'Bedo panelini aç' : 'Open Bedo panel'
  );
  const approvalBadgeText = translate(
    t,
    'operator.approvalNeeded',
    isTr ? 'Onay' : 'Confirm'
  );

  let primaryText = '';
  let tooltipText = '';

  if (voiceSteerActive && canInteractLive) {
    primaryText = isTr ? 'Dinliyor — yönlendirmeyi söyleyin...' : 'Listening — speak to steer...';
    tooltipText = primaryText;
  } else if (isApproval && pendingApproval) {
    primaryText =
      String(pendingApproval.summary || '').trim() ||
      String(pendingApproval.actionType || '').trim() ||
      translate(t, 'operator.awaitingApproval', isTr ? 'Onay bekleniyor' : 'Awaiting approval');
    tooltipText = String(pendingApproval.detail || pendingApproval.summary || primaryText);
  } else if (isStopping) {
    primaryText = translate(t, 'operator.stopping', isTr ? 'Durduruluyor...' : 'Stopping...');
    tooltipText = primaryText;
  } else if (isError) {
    primaryText =
      String(operatorState?.lastError || '').trim() ||
      translate(t, 'operator.error', isTr ? 'Görev durduruldu' : 'Task error');
    tooltipText = primaryText;
  } else if (isCompleted) {
    primaryText =
      String(operatorState?.lastSummary || '').trim() ||
      translate(t, 'operator.completed', isTr ? 'Tamamlandı' : 'Completed');
    tooltipText = primaryText;
  } else {
    primaryText =
      stepLabel ||
      goal ||
      translate(
        t,
        stepIndex > 0 ? 'operator.working' : 'operator.starting',
        stepIndex > 0
          ? (isTr ? 'Çalışıyor...' : 'Working...')
          : (isTr ? 'Hazırlanıyor...' : 'Starting...')
      );
    tooltipText = goal && primaryText !== goal ? `${primaryText} — ${goal}` : primaryText;
  }

  const toneClass = isError
    ? 'is-error'
    : isStopping
      ? 'is-stopping'
      : isApproval
        ? 'is-approval'
        : isCompleted
          ? 'is-completed'
          : 'is-running';

  const canSubmitSteer = Boolean(steerDraft.trim() || steerImage);

  const handleSteerSubmit = (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    if (!canSubmitSteer) return;
    const cleanText = steerDraft.trim();
    const img = steerImage;
    setSteerDraft('');
    setSteerImage(null);
    onToggleSteeringOpen?.(false);
    onSteer?.({ text: cleanText, referenceImageDataUrl: img || undefined });
  };

  const handleSteerPaste = async (e) => {
    const dataUrl = await extractImageFromClipboard(
      e,
      () => window.twocode?.readClipboardImage?.()
    );
    if (dataUrl) {
      e.preventDefault();
      setSteerImage(dataUrl);
    }
  };

  return (
    <div
      className={`operator-live-strip ${toneClass} ${steeringOpen && canInteractLive ? 'is-steering' : ''}`}
      style={{ '--operator-eye-accent': resolvedAppearance.eyeColorHex }}
      role="status"
      aria-live="polite"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="operator-live-left">
        <button
          type="button"
          className={`operator-live-avatar operator-live-avatar-btn ${toneClass}`}
          onClick={(e) => {
            e.stopPropagation();
            onExpandToBedo?.();
          }}
          title={strategy ? `${expandTitle} (${String(strategy).toUpperCase()})` : expandTitle}
          aria-label={expandTitle}
        >
          <BedoLogoMark size={20} appearance={settings} />
        </button>
      </div>

      {steeringOpen && canInteractLive && !isApproval ? (
        <form className="operator-live-steer-form" onSubmit={handleSteerSubmit}>
          {steerImage && (
            <span className="operator-live-steer-thumb-wrap">
              <img src={steerImage} alt="" className="operator-live-steer-thumb" />
              <button
                type="button"
                className="operator-live-steer-thumb-clear"
                onClick={() => setSteerImage(null)}
                aria-label={isTr ? 'Görseli kaldır' : 'Remove image'}
              >
                <X size={9} strokeWidth={2.6} />
              </button>
            </span>
          )}
          <input
            ref={steerInputRef}
            type="text"
            className="operator-live-steer-input"
            value={steerDraft}
            onChange={(e) => setSteerDraft(e.target.value)}
            onPaste={handleSteerPaste}
            placeholder={steerPlaceholder}
            aria-label={steerHint}
          />
          <button
            type="submit"
            className={`operator-live-btn is-steer-send ${canSubmitSteer ? 'is-ready' : ''}`}
            disabled={!canSubmitSteer}
            title={isTr ? 'Gönder' : 'Send'}
            aria-label={isTr ? 'Gönder' : 'Send'}
          >
            <ArrowUp size={11} strokeWidth={2.6} />
          </button>
          <button
            type="button"
            className="operator-live-btn is-icon"
            onClick={() => {
              setSteerDraft('');
              setSteerImage(null);
              onToggleSteeringOpen?.(false);
            }}
            title={isTr ? 'Kapat' : 'Close'}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={11} strokeWidth={2.4} />
          </button>
        </form>
      ) : (
        <div
          className={`operator-live-body ${canInteractLive && !isApproval ? 'is-clickable' : ''}`}
          title={canInteractLive && !isApproval ? `${tooltipText} · ${steerHint}` : tooltipText}
          onClick={() => {
            if (canInteractLive && !isApproval) {
              onToggleSteeringOpen?.(true);
            }
          }}
        >
          {isApproval && (
            <span className="operator-live-approval-badge">{approvalBadgeText}</span>
          )}
          <span className="operator-live-label">{primaryText}</span>
        </div>
      )}

      <div className="operator-live-actions">
        {isApproval && pendingApproval && (
          <>
            <button
              type="button"
              className="operator-live-btn is-approve"
              disabled={resolvingApprovalId === pendingApproval.approvalId}
              onClick={() => {
                if (resolvingApprovalId === pendingApproval.approvalId) return;
                setResolvingApprovalId(pendingApproval.approvalId);
                onApprove?.(pendingApproval);
              }}
              title={approveLabel}
              aria-label={approveLabel}
            >
              <Check size={12} strokeWidth={2.6} />
              <span>{approveLabel}</span>
            </button>
            <button
              type="button"
              className="operator-live-btn is-reject"
              disabled={resolvingApprovalId === pendingApproval.approvalId}
              onClick={() => {
                if (resolvingApprovalId === pendingApproval.approvalId) return;
                setResolvingApprovalId(pendingApproval.approvalId);
                onReject?.(pendingApproval);
              }}
              title={rejectLabel}
              aria-label={rejectLabel}
            >
              <X size={12} strokeWidth={2.5} />
              <span>{rejectLabel}</span>
            </button>
          </>
        )}

        {canInteractLive && !isApproval && !steeringOpen && (
          <>
            <button
              type="button"
              className="operator-live-btn is-icon"
              onClick={() => onToggleSteeringOpen?.(true)}
              title={steerHint}
              aria-label={steerHint}
            >
              <MessageSquare size={11} strokeWidth={2.2} />
            </button>
            {typeof onToggleVoiceSteer === 'function' && (
              <button
                type="button"
                className={`operator-live-btn is-icon ${voiceSteerActive ? 'is-voice-active' : ''}`}
                onClick={() => onToggleVoiceSteer?.()}
                title={voiceSteerTitle}
                aria-label={voiceSteerTitle}
              >
                <Mic size={11} strokeWidth={2.2} />
              </button>
            )}
          </>
        )}

        {!isCompleted && !isError && (
          <button
            type="button"
            className="operator-live-btn is-stop"
            onClick={() => onStop?.('stop_button')}
            disabled={isStopping}
            title={stopTitle}
            aria-label={stopTitle}
          >
            <Square size={8} fill="currentColor" strokeWidth={1.8} />
          </button>
        )}
      </div>
    </div>
  );
}
