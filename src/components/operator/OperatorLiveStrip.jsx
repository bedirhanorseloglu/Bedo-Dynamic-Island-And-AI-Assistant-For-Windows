import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, Check, CircleAlert, CircleCheck, MessageSquare, Mic, Minimize2, ShieldQuestion, Square, X } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark.jsx';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { extractImageFromClipboard } from '../../operator/imageAttachment.mjs';
import { livePresentation } from '../../operator/livePresentation.mjs';
import './operator.css';

function Tool({ label, kind, icon: Icon, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} className={'operator-live-btn ' + kind} {...props}>
      <Icon size={kind === 'is-stop' ? 11 : 15} fill={kind === 'is-stop' ? 'currentColor' : 'none'} />
    </button>
  );
}

function SteeringForm({ tr, onSteer, onClose, hint }) {
  const [text, setText] = useState('');
  const [image, setImage] = useState(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, []);
  const ready = !sending && Boolean(text.trim() || image);
  async function submit(event) {
    event.preventDefault();
    if (!ready) return;
    setSending(true);
    try {
      const result = await onSteer?.({ text: text.trim(), referenceImageDataUrl: image || undefined });
      if (!result || result.ok === false) setFailed(true);
      else onClose();
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }
  return (
    <form className="operator-live-steer-form" onSubmit={submit}>
      {image && <button type="button" className="operator-live-thumb" onClick={() => setImage(null)}
        aria-label={tr ? 'Görseli kaldır' : 'Remove image'}>
        <img src={image} alt="" /><X size={12} />
      </button>}
      <input ref={input} type="text" className="operator-live-steer-input" value={text} readOnly={sending}
        aria-label={hint} onChange={e => { setText(e.target.value); setFailed(false); }}
        placeholder={tr ? 'Talimat yaz veya görsel yapıştır' : 'Type or paste a screenshot'}
        onPaste={async e => {
          const data = await extractImageFromClipboard(e, () => window.twocode?.readClipboardImage?.());
          if (data) setImage(data);
        }} />
      {failed && <span role="alert">{tr ? 'İletilemedi' : 'Failed'}</span>}
      <Tool type="submit" kind="is-steer-send" disabled={!ready} label={tr ? 'Gönder' : 'Send'} icon={ArrowUp} />
      <Tool kind="is-icon" onClick={onClose} label={tr ? 'Kapat' : 'Close'} icon={X} />
    </form>
  );
}

function Decision({ approval, tr, onApprove, onReject, retry }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function resolve(callback) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await callback?.(approval);
      if (result?.ok) return;
    } catch {
      // The request is still pending. Leave both choices available for retry.
    }
    setFailed(true);
    setBusy(false);
  }
  return (
    <div className="operator-decision">
      {failed && <span role="alert">{retry}</span>}
      <button type="button" className="operator-live-btn is-reject" disabled={busy}
        onClick={() => resolve(onReject)}><X size={14} />{tr ? 'Reddet' : 'Reject'}</button>
      <button type="button" className="operator-live-btn is-approve" disabled={busy}
        onClick={() => resolve(onApprove)}><Check size={15} />{tr ? 'Onayla' : 'Approve'}</button>
    </div>
  );
}

export default function OperatorLiveStrip({
  operatorState: current, settings, voiceSteerActive = false, onApprove, onReject, onStop,
  onSteer, onToggleSteeringOpen, onToggleVoiceSteer, onExpandToBedo, onMinimize,
  inline = false,
}) {
  const operatorState = current ?? {};
  const tr = !String(settings?.language || 'tr').toLowerCase().startsWith('en');
  const view = livePresentation(operatorState, tr ? 'tr' : 'en', voiceSteerActive);
  const { tone, approval, terminal, listening, title, step, detail } = view;
  const { pendingApproval } = operatorState;
  const edit = !inline && view.editing;
  const canWrite = !inline && view.interactive && !listening;
  const hint = tr ? 'Ajana yaz' : 'Steer by text';
  const appearance = resolveRoboAppearance(settings);
  const StatusIcon = listening ? AudioLines : tone === 'completed' ? CircleCheck
    : tone === 'error' ? CircleAlert : null;
  const Text = canWrite || (terminal && !inline && onExpandToBedo) ? 'button' : 'div';
  const classes = ['operator-live-strip', 'is-' + tone, edit && 'is-steering', inline && 'bedo-operator-inline-banner'];
  return (
    <div className={classes.filter(Boolean).join(' ')} onClick={e => e.stopPropagation()}
      style={{ '--operator-eye-accent': appearance.eyeColorHex }}>
      <div className="operator-live-row">
        {!inline && <button type="button" className="operator-live-avatar" onClick={onExpandToBedo}
          title={tr ? 'Bedo panelini aç' : 'Open Bedo panel'} aria-label={tr ? 'Bedo panelini aç' : 'Open Bedo panel'}>
          <BedoLogoMark size={30} appearance={settings} />
        </button>}
        {edit ? <SteeringForm tr={tr} hint={hint} onSteer={onSteer} onClose={() => onToggleSteeringOpen?.(false)} />
          : <Text className="operator-live-body" aria-live="polite" aria-atomic="true"
              title={[title, detail, canWrite && hint].filter(Boolean).join('\n')}
              {...(Text === 'button' ? { type: 'button', onClick: terminal ? onExpandToBedo : () => onToggleSteeringOpen?.(true) } : {})}>
              {approval && <span className="operator-live-caption"><ShieldQuestion size={13} />
                {tr ? 'Onay bekleniyor' : 'Approval needed'}</span>}
              <span className="operator-live-heading">
                {!approval && StatusIcon && <StatusIcon size={15} />}
                <span className="operator-live-label">{title}</span>
              </span>
              {!approval && (step || detail) && <span className="operator-live-meta">
                {step && <span className="operator-live-step">{step}</span>}
                {detail && <span className="operator-live-context">{detail}</span>}
              </span>}
            </Text>}
        {!terminal && <div className="operator-live-actions">
          {inline && onMinimize && <Tool kind="is-icon" label={tr ? 'Küçült' : 'Minimize'} icon={Minimize2} onClick={onMinimize} />}
          {!inline && view.interactive && !edit && <>
            {!listening && <Tool kind="is-icon" label={hint} icon={MessageSquare} onClick={() => onToggleSteeringOpen?.(true)} />}
            {onToggleVoiceSteer && <Tool kind="is-icon" aria-pressed={listening}
              label={listening ? (tr ? 'Dinlemeyi bitir' : 'Stop listening') : (tr ? 'Sesle yönlendir' : 'Steer by voice')}
              icon={Mic} onClick={onToggleVoiceSteer} />}
          </>}
          <Tool kind="is-stop" icon={Square} disabled={tone === 'stopping'}
            label={tr ? 'Durdur (Esc)' : 'Stop (Esc)'} onClick={() => onStop?.('stop_button')} />
        </div>}
      </div>
      {approval && pendingApproval && <>
        {detail && <div className="operator-live-detail" tabIndex={0} title={detail}>{detail}</div>}
        <Decision key={pendingApproval.approvalId} {...{ approval: pendingApproval, tr, onApprove, onReject, retry: view.retry }} />
      </>}
    </div>
  );
}
