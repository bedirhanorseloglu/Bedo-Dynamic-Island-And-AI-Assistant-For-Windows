const labels = {
  tr: { approval: 'Onay bekleniyor', running: 'Çalışıyor', start: 'Hazırlanıyor', listening: 'Dinliyorum',
    completed: 'Tamamlandı', error: 'Görev tamamlanamadı', stopping: 'Durduruluyor', stopped: 'Durduruldu',
    step: 'Adım', retry: 'İletilemedi. Tekrar deneyin.', steer: 'Yeni talimatınızı söyleyin' },
  en: { approval: 'Approval needed', running: 'Working', start: 'Starting', listening: 'Listening',
    completed: 'Completed', error: 'Task failed', stopping: 'Stopping', stopped: 'Stopped',
    step: 'Step', retry: 'Could not send. Try again.', steer: 'Speak to update the task' },
};

export function livePresentation(status = {}, lang = 'tr', voice = false) {
  const copy = labels[lang] || labels.tr;
  const { state, pendingApproval, stepIndex, stepLabel, goal } = status;
  const terminal = ['completed', 'error', 'stopped'].includes(state);
  const stopping = state === 'stopping';
  const approval = !terminal && !stopping && Boolean(pendingApproval || state === 'awaiting_approval');
  const interactive = !terminal && !stopping && !approval;
  const editing = interactive && Boolean(status.steeringOpen);
  const listening = interactive && voice && !editing;
  const tone = terminal || stopping ? state : approval ? 'approval' : 'running';
  const title = approval ? pendingApproval?.summary || copy.approval
    : terminal || stopping ? copy[tone]
    : listening ? copy.listening : stepLabel || goal || (stepIndex ? copy.running : copy.start);
  const summary = /^(?:görev tamamlandı|task completed|completed|tamamlandı)[.!]?$/i.test(status.lastSummary?.trim() || '')
    ? goal : status.lastSummary;
  const detail = approval ? pendingApproval?.detail
    : terminal ? (state === 'error' ? status.lastError : summary)
    : listening ? copy.steer : goal;
  const step = interactive && Number.isInteger(stepIndex) && stepIndex > 0
    ? copy.step + ' ' + stepIndex : '';
  return {
    tone, title, step, detail: detail && detail !== title ? detail : '',
    approval, terminal, interactive, editing, listening, retry: copy.retry,
    height: approval ? 124 : terminal ? 64 : 56,
  };
}
