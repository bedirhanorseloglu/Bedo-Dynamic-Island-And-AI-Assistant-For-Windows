export const OPERATOR_ACTIVE_STATES = new Set([
  'running',
  'awaiting_approval',
  'stopping',
]);

export const INITIAL_OPERATOR_STATUS = Object.freeze({
  available: true,
  state: 'idle',
  taskId: null,
  goal: '',
  stepIndex: 0,
  maxSteps: 18,
  stepLabel: '',
  strategy: null,
  pendingApproval: null,
  steeringOpen: false,
  agentModeEnabled: false,
  lastSummary: '',
  lastError: null,
});

export function createInitialOperatorStatus(overrides = {}) {
  return {
    ...INITIAL_OPERATOR_STATUS,
    ...overrides,
    pendingApproval: overrides.pendingApproval
      ? { ...overrides.pendingApproval }
      : null,
  };
}

export function isOperatorActive(status) {
  if (!status || typeof status !== 'object') return false;
  return OPERATOR_ACTIVE_STATES.has(status.state);
}

export function getDynamicOperatorWidth(status) {
  if (status?.pendingApproval || status?.state === 'awaiting_approval') {
    return 440;
  }
  if (status && status.steeringOpen) {
    return 468;
  }
  return 344;
}

function normalizePendingApproval(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const approvalId = String(raw.approvalId || raw.approval_id || '').trim();
  if (!approvalId) return null;
  return {
    approvalId,
    actionType: String(raw.actionType || raw.action_type || 'unknown_destructive'),
    summary: String(raw.summary || ''),
    detail: String(raw.detail || ''),
  };
}

export function reduceOperatorStatus(prev, event) {
  const base = prev && typeof prev === 'object'
    ? prev
    : createInitialOperatorStatus();

  if (!event || typeof event !== 'object') {
    return base;
  }

  const eventType = event.type;

  switch (eventType) {
    case 'status_sync': {
      const next = event.status && typeof event.status === 'object' ? event.status : event;
      return {
        ...base,
        available: next.available !== undefined ? Boolean(next.available) : base.available,
        state: typeof next.state === 'string' ? next.state : base.state,
        taskId: next.taskId !== undefined ? next.taskId : base.taskId,
        goal: next.goal !== undefined ? String(next.goal || '') : base.goal,
        stepIndex: Number.isFinite(Number(next.stepIndex)) ? Number(next.stepIndex) : base.stepIndex,
        maxSteps: Number.isFinite(Number(next.maxSteps)) ? Number(next.maxSteps) : base.maxSteps,
        stepLabel: next.stepLabel !== undefined ? String(next.stepLabel || '') : base.stepLabel,
        strategy: next.strategy !== undefined ? next.strategy : base.strategy,
        pendingApproval: next.pendingApproval !== undefined
          ? normalizePendingApproval(next.pendingApproval)
          : base.pendingApproval,
        agentModeEnabled: next.agentModeEnabled !== undefined
          ? Boolean(next.agentModeEnabled)
          : base.agentModeEnabled,
        lastSummary: next.lastSummary !== undefined ? String(next.lastSummary || '') : base.lastSummary,
        lastError: next.lastError !== undefined ? next.lastError : base.lastError,
      };
    }

    case 'set_agent_mode':
      return {
        ...base,
        agentModeEnabled: Boolean(event.enabled ?? event.agentModeEnabled),
      };

    case 'set_steering_open':
      return {
        ...base,
        steeringOpen: Boolean(event.open ?? event.steeringOpen),
      };

    case 'task_steered':
      return {
        ...base,
        state: base.state === 'stopping' ? 'stopping' : 'running',
        taskId: event.taskId || event.task_id || base.taskId,
        goal: event.goal ? String(event.goal) : base.goal,
        stepLabel: String(event.label || event.text || base.stepLabel || ''),
        pendingApproval: null,
        steeringOpen: false,
        lastError: null,
      };

    case 'task_started':
      return {
        ...base,
        state: 'running',
        taskId: event.taskId || event.task_id || base.taskId || null,
        goal: String(event.goal ?? base.goal ?? ''),
        stepIndex: 0,
        maxSteps: Number.isFinite(Number(event.maxSteps ?? event.max_steps))
          ? Number(event.maxSteps ?? event.max_steps)
          : base.maxSteps,
        stepLabel: String(event.label || event.stepLabel || ''),
        strategy: event.strategy ?? null,
        pendingApproval: null,
        steeringOpen: false,
        lastError: null,
      };

    case 'step_update':
      return {
        ...base,
        state: base.state === 'stopping' ? 'stopping' : 'running',
        taskId: event.taskId || event.task_id || base.taskId,
        stepIndex: Number.isFinite(Number(event.stepIndex ?? event.step_index))
          ? Number(event.stepIndex ?? event.step_index)
          : base.stepIndex,
        maxSteps: Number.isFinite(Number(event.maxSteps ?? event.max_steps))
          ? Number(event.maxSteps ?? event.max_steps)
          : base.maxSteps,
        stepLabel: String(event.label ?? event.stepLabel ?? base.stepLabel ?? ''),
        strategy: event.strategy !== undefined ? event.strategy : base.strategy,
      };

    case 'target_highlight':
      return {
        ...base,
        strategy: event.strategy !== undefined ? event.strategy : base.strategy,
        stepLabel: event.label ? String(event.label) : base.stepLabel,
      };

    case 'approval_request': {
      const approval = normalizePendingApproval(event.approval || event);
      return {
        ...base,
        state: 'awaiting_approval',
        taskId: event.taskId || event.task_id || base.taskId,
        pendingApproval: approval,
        stepLabel: approval?.summary || base.stepLabel,
      };
    }

    case 'approval_resolved':
      return {
        ...base,
        state: event.approved ? 'running' : 'stopping',
        pendingApproval: null,
      };

    case 'stopping':
      return {
        ...base,
        state: 'stopping',
        pendingApproval: null,
      };

    case 'task_completed':
      return {
        ...base,
        state: 'completed',
        taskId: null,
        pendingApproval: null,
        steeringOpen: false,
        stepIndex: Number.isFinite(Number(event.stepsExecuted ?? event.steps_executed))
          ? Number(event.stepsExecuted ?? event.steps_executed)
          : base.stepIndex,
        lastSummary: String(event.summary || ''),
        lastError: null,
      };

    case 'task_stopped':
      return {
        ...base,
        state: 'stopped',
        taskId: null,
        pendingApproval: null,
        steeringOpen: false,
        lastSummary: String(event.reason || event.summary || base.lastSummary || ''),
        lastError: null,
      };

    case 'task_error':
      return {
        ...base,
        state: 'error',
        taskId: null,
        pendingApproval: null,
        steeringOpen: false,
        lastError: String(event.error || 'Unknown operator error'),
      };

    case 'reset':
      return createInitialOperatorStatus({
        available: base.available,
        agentModeEnabled: base.agentModeEnabled,
      });

    default:
      return base;
  }
}
