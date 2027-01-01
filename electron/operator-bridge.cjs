const { EventEmitter } = require('events');
const { spawn: defaultSpawn } = require('child_process');
const { randomUUID } = require('crypto');
const { getAvailablePythonExe, getPythonBootstrapStatus } = require('./python-bootstrap.cjs');
const {
  ACTIVE_STATES,
  DEFAULT_OPERATOR_STATUS,
  PURE_APPROVE_COMMAND_RE,
  PURE_REJECT_COMMAND_RE,
  PURE_STOP_COMMAND_RE,
  normalizeOperatorProvider,
  resolveOperatorPaths,
} = require('./operator-paths.cjs');
const {
  OperatorHighlightController,
  buildHighlightHtml,
  computeHighlightDipBounds,
  resolveHighlightAppearance,
} = require('./operator-highlight.cjs');

class OperatorBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this._electronApp = options.electronApp || null;
    this._globalShortcut = options.globalShortcut || null;
    this._spawn = options.spawn || options.spawnFn || defaultSpawn;
    this._resolvePythonFn = options.resolvePythonFn || getAvailablePythonExe;
    this._resolvePathsFn = options.resolvePathsFn || null;
    this._getBootstrapStateFn = options.getBootstrapStateFn || getPythonBootstrapStatus;
    this._getSettingsFn = options.getSettingsFn || (() => ({}));
    this._onRevealIslandFn = options.onRevealIslandFn || null;
    this._onPrepareDesktopTaskFn = options.onPrepareDesktopTaskFn || null;
    this._customUserDataDir = options.userDataDir || '';
    this._customProjectDir = options.projectDir || null;
    this._abortTimeoutMs = Number.isFinite(Number(options.abortTimeoutMs))
      ? Math.max(50, Number(options.abortTimeoutMs))
      : 1200;
    this._highlightDefaultDurationMs = Number.isFinite(Number(options.highlightDefaultDurationMs))
      ? Math.max(100, Number(options.highlightDefaultDurationMs))
      : 950;
    this._maxSteps = Number.isFinite(Number(options.maxSteps))
      ? Math.max(1, Number(options.maxSteps))
      : 18;

    this._highlight = new OperatorHighlightController({
      BrowserWindow: options.BrowserWindow || null,
      screen: options.screen || null,
      getSettingsFn: () => this._getSettingsSafe(),
      defaultDurationMs: this._highlightDefaultDurationMs,
    });

    this._proc = null;
    this._stdoutBuffer = '';
    this._workerReady = false;
    this._stoppingWorker = false;
    this._escapeRegistered = false;
    this._abortTimer = null;
    this._lastResolvedApprovalId = null;

    this._state = {
      ...DEFAULT_OPERATOR_STATUS,
      maxSteps: this._maxSteps,
    };
  }

  _getUserDataDir() {
    if (this._customUserDataDir) return this._customUserDataDir;
    try {
      return this._electronApp?.getPath?.('userData') || '';
    } catch {
      return '';
    }
  }

  _getSettingsSafe() {
    try {
      return this._getSettingsFn?.() || {};
    } catch {
      return {};
    }
  }

  _localize(language, trText, enText) {
    const norm = String(language || '').trim().toLowerCase();
    return norm === 'en' || norm === 'english' ? enText : trText;
  }

  _resolveLanguage(explicitLanguage) {
    const settings = this._getSettingsSafe();
    const raw = String(explicitLanguage || settings.language || 'tr').trim().toLowerCase();
    if (raw === 'en' || raw === 'english') return 'en';
    return 'tr';
  }

  _collectApiKeys() {
    const settings = this._getSettingsSafe();
    const geminiAllowed = settings.geminiEnabled !== false;
    const openaiAllowed = settings.codexEnabled !== false && settings.openaiEnabled !== false;
    const anthropicAllowed = settings.claudeEnabled !== false && settings.anthropicEnabled !== false;
    return {
      gemini: geminiAllowed
        ? String(settings.geminiApiKey || process.env.BEDO_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim()
        : '',
      openai: openaiAllowed
        ? String(settings.openaiApiKey || settings.codexApiKey || process.env.BEDO_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '').trim()
        : '',
      anthropic: anthropicAllowed
        ? String(settings.anthropicApiKey || settings.claudeApiKey || process.env.BEDO_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || '').trim()
        : '',
    };
  }

  updateApiKeys() {
    const isAlive = Boolean(
      this._proc &&
      !this._proc.killed &&
      (this._proc.exitCode === null || this._proc.exitCode === undefined)
    );
    if (!isAlive) return false;
    const keys = this._collectApiKeys();
    return this._writeToWorker({
      cmd: 'update_keys',
      gemini_api_key: keys.gemini,
      openai_api_key: keys.openai,
      anthropic_api_key: keys.anthropic,
    });
  }

  _selectProviderAndKeys(requestedProvider) {
    const normalized = normalizeOperatorProvider(requestedProvider);
    const keys = this._collectApiKeys();
    if (keys[normalized]) {
      return { provider: normalized, keys, ok: true };
    }
    const fallback = ['gemini', 'openai', 'anthropic'].find((p) => Boolean(keys[p]));
    if (fallback) {
      return { provider: fallback, keys, ok: true };
    }
    return { provider: normalized, keys, ok: false };
  }

  getBootstrapState() {
    try {
      const st = this._getBootstrapStateFn?.();
      return st && typeof st === 'object' ? st : { state: 'idle' };
    } catch {
      return { state: 'idle' };
    }
  }

  resolvePaths() {
    return resolveOperatorPaths({
      customProjectDir: this._customProjectDir,
      userDataDir: this._getUserDataDir(),
      resolvePythonFn: this._resolvePythonFn,
      resolvePathsFn: this._resolvePathsFn,
    });
  }

  getStatus() {
    const paths = this.resolvePaths();
    return {
      ...this._state,
      available: paths.available,
      pendingApproval: this._state.pendingApproval
        ? { ...this._state.pendingApproval }
        : null,
    };
  }

  _emitStatus() {
    const snapshot = this.getStatus();
    this.emit('status', snapshot);
    return snapshot;
  }

  _emitNormalizedEvent(event) {
    this.emit('event', {
      ...event,
      timestamp: event.timestamp || Date.now(),
    });
  }

  _clearAbortTimer() {
    if (this._abortTimer) {
      clearTimeout(this._abortTimer);
      this._abortTimer = null;
    }
  }

  _writeToWorker(payload) {
    if (!this._proc || !this._proc.stdin || this._proc.stdin.destroyed) {
      return false;
    }
    try {
      this._proc.stdin.write(JSON.stringify(payload) + '\n', 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  syncEscapeShortcut() {
    const shouldBeArmed = this._state.state === 'running' || this._state.state === 'awaiting_approval';
    const gs = this._globalShortcut;

    if (shouldBeArmed) {
      if (!gs || typeof gs.register !== 'function') return false;
      try {
        const ok = gs.register('Escape', () => {
          this.stopTask('esc_shortcut');
        });
        if (!ok) {
          console.warn('[OperatorBridge] Could not register global Escape emergency stop shortcut.');
          this._escapeRegistered = false;
          return false;
        }
        this._escapeRegistered = true;
        return true;
      } catch (err) {
        console.warn('[OperatorBridge] Error registering Escape shortcut:', err?.message || err);
        this._escapeRegistered = false;
        return false;
      }
    }

    if (this._escapeRegistered) {
      this._escapeRegistered = false;
      try { gs?.unregister?.('Escape'); } catch {}
    }
    return false;
  }

  _forceUnregisterEscape() {
    if (this._escapeRegistered) {
      this._escapeRegistered = false;
      try { this._globalShortcut?.unregister?.('Escape'); } catch {}
    }
  }

  hideHighlight() {
    this._highlight.hide();
  }

  _ensureWorker(paths, keys) {
    const isAlive = Boolean(
      this._proc &&
      !this._proc.killed &&
      (this._proc.exitCode === null || this._proc.exitCode === undefined)
    );
    if (isAlive) {
      const updated = this._writeToWorker({
        cmd: 'update_keys',
        gemini_api_key: keys.gemini,
        openai_api_key: keys.openai,
        anthropic_api_key: keys.anthropic,
      });
      if (!updated) throw new Error('Could not update Operator provider settings.');
      return this._proc;
    }
    this._proc = null;

    const env = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONUNBUFFERED: '1',
    };
    // Settings may disable a provider even when Windows exports its credentials.
    for (const name of Object.keys(env)) {
      if (/^(?:BEDO_)?(?:OPENAI|GEMINI|ANTHROPIC)_API_KEY$/i.test(name)) delete env[name];
    }
    if (keys.gemini) env.BEDO_GEMINI_API_KEY = keys.gemini;
    if (keys.openai) env.BEDO_OPENAI_API_KEY = keys.openai;
    if (keys.anthropic) env.BEDO_ANTHROPIC_API_KEY = keys.anthropic;

    this._stdoutBuffer = '';
    this._workerReady = false;
    this._stoppingWorker = false;

    const proc = this._spawn(paths.pythonExe, ['-u', paths.runnerScript], {
      cwd: paths.projectDir,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this._proc = proc;

    try { proc.stdin?.on?.('error', () => {}); } catch {}
    try { proc.stdout?.on?.('error', () => {}); } catch {}
    try { proc.stderr?.on?.('error', () => {}); } catch {}

    proc.stdout?.setEncoding?.('utf8');
    proc.stdout?.on?.('data', (chunk) => {
      if (this._proc === proc) this._handleStdoutChunk(chunk);
    });
    proc.stderr?.on?.('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (text) this.emit('stderr', text);
    });

    proc.on?.('error', (err) => {
      if (this._proc !== proc) return;
      this._clearAbortTimer();
      const wasActive = ACTIVE_STATES.has(this._state.state);
      const activeTaskId = this._state.taskId;
      this._proc = null;
      this._workerReady = false;
      this._stoppingWorker = false;
      this.hideHighlight();
      if (wasActive) {
        this._state = {
          ...this._state,
          state: 'error',
          taskId: null,
          pendingApproval: null,
          lastError: err?.message || 'Operator worker error',
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_error',
          taskId: activeTaskId,
          error: this._state.lastError,
        });
        this._emitStatus();
      }
      this.emit('error', err);
    });

    proc.on?.('exit', (code, signal) => {
      if (this._proc !== proc) {
        this.emit('exit', { code, signal, graceful: true });
        return;
      }
      this._clearAbortTimer();
      const wasStoppingWorker = this._stoppingWorker;
      const prevState = this._state.state;
      const activeTaskId = this._state.taskId;
      this._proc = null;
      this._workerReady = false;
      this._stoppingWorker = false;
      this.hideHighlight();

      if (prevState === 'stopping') {
        this._state = {
          ...this._state,
          state: 'stopped',
          taskId: null,
          pendingApproval: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_stopped',
          taskId: activeTaskId,
          source: 'stop_button',
          reason: 'Worker terminated',
        });
        this._emitStatus();
      } else if (!wasStoppingWorker && (prevState === 'running' || prevState === 'awaiting_approval')) {
        const errMsg = `Operator worker exited unexpectedly (code: ${code})`;
        this._state = {
          ...this._state,
          state: 'error',
          taskId: null,
          pendingApproval: null,
          lastError: errMsg,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_error',
          taskId: activeTaskId,
          error: errMsg,
        });
        this._emitStatus();
      } else {
        this.syncEscapeShortcut();
      }

      this.emit('exit', { code, signal, graceful: wasStoppingWorker });
    });

    return proc;
  }

  _handleStdoutChunk(chunk) {
    this._stdoutBuffer += chunk.toString('utf8');
    let idx;
    while ((idx = this._stdoutBuffer.indexOf('\n')) !== -1) {
      const line = this._stdoutBuffer.slice(0, idx).trim();
      this._stdoutBuffer = this._stdoutBuffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        this._applyWorkerMessage(msg);
      } catch (err) {
        this.emit('parse-error', { line, error: err?.message || String(err) });
      }
    }
  }

  _applyWorkerMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    const taskId = msg.task_id || msg.taskId || this._state.taskId || null;
    if (msg.type !== 'ready' && msg.type !== 'pong') {
      if (!taskId || taskId !== this._state.taskId) return;
      if (this._state.state === 'stopping' &&
          !['task_completed', 'task_error', 'task_stopped'].includes(msg.type)) return;
    }

    switch (msg.type) {
      case 'ready':
        this._workerReady = true;
        this.emit('ready', msg);
        break;

      case 'pong':
        this.emit('pong', msg);
        break;

      case 'task_started': {
        this._lastResolvedApprovalId = null;
        this._state = {
          ...this._state,
          state: 'running',
          taskId,
          goal: String(msg.goal ?? this._state.goal ?? ''),
          pendingApproval: null,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_started',
          taskId,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      case 'task_steered': {
        const steerText = String(msg.text || '').trim();
        const label = String(msg.label || steerText || this._state.stepLabel || '');
        const nextGoal = steerText
          ? (this._state.goal ? `${this._state.goal}  ${steerText}` : steerText)
          : this._state.goal;

        this._state = {
          ...this._state,
          state: this._state.state === 'stopping' ? 'stopping' : 'running',
          taskId,
          goal: nextGoal,
          pendingApproval: null,
          stepLabel: label,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_steered',
          taskId,
          text: steerText,
          hasImage: Boolean(msg.has_image ?? msg.hasImage),
          label,
          goal: nextGoal,
        });
        this._emitStatus();
        break;
      }

      case 'step_update': {
        const stepIndex = Number.isFinite(Number(msg.step_index ?? msg.stepIndex))
          ? Number(msg.step_index ?? msg.stepIndex)
          : this._state.stepIndex;
        const maxSteps = Number.isFinite(Number(msg.max_steps ?? msg.maxSteps))
          ? Number(msg.max_steps ?? msg.maxSteps)
          : this._state.maxSteps;
        const label = String(msg.label || '');
        const strategy = msg.strategy !== undefined ? msg.strategy : this._state.strategy;
        const phase = String(msg.phase || '');

        if (phase === 'observing') {
          this.hideHighlight();
        }

        this._state = {
          ...this._state,
          state: this._state.state === 'stopping' ? 'stopping' : 'running',
          taskId,
          stepIndex,
          maxSteps,
          stepLabel: label,
          pendingApproval: null,
          strategy,
        };
        this._emitNormalizedEvent({
          type: 'step_update',
          taskId,
          stepIndex,
          maxSteps,
          phase,
          label,
          strategy,
        });
        this._emitStatus();
        break;
      }

      case 'target_highlight': {
        const dipBounds = this._highlight.show(msg);
        this._emitNormalizedEvent({
          type: 'target_highlight',
          taskId,
          action: msg.action || 'click',
          rect: msg.rect || null,
          point: msg.point || null,
          dipBounds,
          strategy: msg.strategy || 'uia',
          label: String(msg.label || ''),
          durationMs: Number(msg.duration_ms ?? msg.durationMs ?? this._highlightDefaultDurationMs),
        });
        break;
      }

      case 'approval_request': {
        const approval = {
          approvalId: String(msg.approval_id || msg.approvalId || ''),
          actionType: String(msg.action_type || msg.actionType || 'unknown_destructive'),
          riskLevel: String(msg.risk_level || msg.riskLevel || 'critical'),
          summary: String(msg.summary || ''),
          detail: String(msg.detail || ''),
          targetRect: msg.target_rect ?? msg.targetRect ?? null,
        };
        this._state = {
          ...this._state,
          state: 'awaiting_approval',
          taskId,
          pendingApproval: {
            approvalId: approval.approvalId,
            actionType: approval.actionType,
            summary: approval.summary,
            detail: approval.detail,
          },
          stepLabel: approval.summary || this._state.stepLabel,
        };
        this.syncEscapeShortcut();
        try { this._onRevealIslandFn?.({ reason: 'approval_request', taskId, approval }); } catch {}
        this._emitNormalizedEvent({
          type: 'approval_request',
          taskId,
          approval,
        });
        this._emitStatus();
        break;
      }

      case 'approval_resolved': {
        const approved = Boolean(msg.approved);
        this._state = {
          ...this._state,
          state: approved ? 'running' : 'stopping',
          pendingApproval: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'approval_resolved',
          taskId,
          approved,
        });
        this._emitStatus();
        break;
      }

      case 'task_completed': {
        this._clearAbortTimer();
        this.hideHighlight();
        const summary = String(msg.summary || '');
        const stepsExecuted = Number.isFinite(Number(msg.steps_executed ?? msg.stepsExecuted))
          ? Number(msg.steps_executed ?? msg.stepsExecuted)
          : this._state.stepIndex;

        this._state = {
          ...this._state,
          state: 'completed',
          taskId: null,
          stepIndex: stepsExecuted,
          pendingApproval: null,
          lastSummary: summary,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_completed',
          taskId,
          summary,
          stepsExecuted,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      case 'task_stopped': {
        this._clearAbortTimer();
        this.hideHighlight();
        const source = String(msg.source || 'stop_button');
        const reason = String(msg.reason || '');

        this._state = {
          ...this._state,
          state: 'stopped',
          taskId: null,
          pendingApproval: null,
          lastSummary: reason,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_stopped',
          taskId,
          source,
          reason,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      case 'task_error': {
        this._clearAbortTimer();
        this.hideHighlight();
        const error = String(msg.error || 'Operator task failed');

        this._state = {
          ...this._state,
          state: 'error',
          taskId: null,
          pendingApproval: null,
          lastError: error,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_error',
          taskId,
          error,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      default:
        this._emitNormalizedEvent({ ...msg, taskId });
        break;
    }
  }

  startTask(opts = {}) {
    const language = this._resolveLanguage(opts.language);

    if (ACTIVE_STATES.has(this._state.state)) {
      return {
        ok: false,
        busy: true,
        error: this._localize(
          language,
          'Bedo Operator şu anda başka bir görev yürütüyor. Önce mevcut görevi tamamlayın veya durdurun.',
          'Bedo Operator is already running a task. Finish or stop the current task first.'
        ),
        status: this.getStatus(),
      };
    }

    const referenceImage = String(opts.referenceImageDataUrl || opts.referenceImage || '').trim();
    let goal = String(opts.goal || '').trim();
    if (!goal && referenceImage) {
      goal = this._localize(
        language,
        'Eklenen ekran görüntüsüne göre masaüstü işlemini yürüt.',
        'Execute the desktop task based on the attached screenshot.'
      );
    }
    if (!goal) {
      return {
        ok: false,
        error: this._localize(
          language,
          'Başlatılacak görev açıklaması boş olamaz.',
          'Task goal cannot be empty.'
        ),
        status: this.getStatus(),
      };
    }

    const providerSelection = this._selectProviderAndKeys(opts.provider);
    // The runner owns the exact-match allowlist and refuses all other local tasks.
    if (!providerSelection.ok) providerSelection.provider = 'local';

    const bootstrapState = this.getBootstrapState();
    if (bootstrapState.state === 'downloading-python' || bootstrapState.state === 'installing-deps') {
      return {
        ok: false,
        bootstrapping: true,
        bootstrapState,
        error: this._localize(
          language,
          'Bedo çalışma ortamı şu anda kuruluyor. Kurulum tamamlandıktan sonra tekrar deneyin.',
          'Bedo Python runtime is currently installing. Please try again once setup finishes.'
        ),
        status: this.getStatus(),
      };
    }

    const paths = this.resolvePaths();
    if (!paths.available) {
      const detail = bootstrapState.state === 'error' && bootstrapState.detail
        ? ` (${bootstrapState.detail})`
        : '';
      const missingPathErr = this._localize(
        language,
        `Bedo Operator çalışma ortamı bulunamadı: ${paths.runnerScript || paths.pythonExe || 'python'}${detail}`,
        `Bedo Operator runtime not found: ${paths.runnerScript || paths.pythonExe || 'python'}${detail}`
      );
      this._state = { ...this._state, state: 'error', lastError: missingPathErr };
      this._emitStatus();
      return { ok: false, error: missingPathErr, status: this.getStatus() };
    }

    const taskId = String(opts.taskId || randomUUID());
    const maxSteps = Number.isFinite(Number(opts.maxSteps))
      ? Math.max(1, Number(opts.maxSteps))
      : this._maxSteps;

    this._clearAbortTimer();
    this._stoppingWorker = false;
    this._lastResolvedApprovalId = null;
    if (this._proc && (this._proc.killed || (this._proc.exitCode !== null && this._proc.exitCode !== undefined))) {
      this._proc = null;
      this._workerReady = false;
    }
    this._highlight.pruneDestroyed();

    this._state = {
      ...this._state,
      available: true,
      state: 'running',
      taskId,
      goal,
      stepIndex: 0,
      maxSteps,
      stepLabel: this._localize(language, 'Görev başlatılıyor...', 'Starting task...'),
      strategy: null,
      pendingApproval: null,
      lastSummary: '',
      lastError: null,
    };

    try {
      this._ensureWorker(paths, providerSelection.keys);
    } catch (err) {
      this._state = {
        ...this._state,
        state: 'error',
        taskId: null,
        lastError: err?.message || String(err),
      };
      this.syncEscapeShortcut();
      this._emitStatus();
      return { ok: false, error: this._state.lastError, status: this.getStatus() };
    }

    let prepContext = null;
    try {
      prepContext = this._onPrepareDesktopTaskFn?.({ taskId, goal, source: opts.source }) || null;
    } catch {}

    const ignoredHwnds = [];
    if (prepContext && Number(prepContext.mainHwnd) > 0) {
      ignoredHwnds.push(Number(prepContext.mainHwnd));
    }
    const highlightHwnd = this._highlight.getNativeHwnd();
    if (highlightHwnd > 0 && !ignoredHwnds.includes(highlightHwnd)) {
      ignoredHwnds.push(highlightHwnd);
    }
    const targetHwnd = prepContext && Number(prepContext.targetHwnd) > 0
      ? Number(prepContext.targetHwnd)
      : 0;

    const startPayload = {
      cmd: 'start_task',
      task_id: taskId,
      goal,
      provider: providerSelection.provider,
      language,
      max_steps: maxSteps,
    };
    if (ignoredHwnds.length > 0) startPayload.ignored_hwnds = ignoredHwnds;
    if (targetHwnd > 0) startPayload.target_hwnd = targetHwnd;
    if (referenceImage) startPayload.reference_image = referenceImage;

    const sent = this._writeToWorker(startPayload);
    if (!sent) {
      this._state = {
        ...this._state,
        state: 'error',
        taskId: null,
        lastError: this._localize(
          language,
          'Bedo Operator işçi sürecine komut gönderilemedi.',
          'Failed to send start_task command to Bedo Operator worker.'
        ),
      };
      this.syncEscapeShortcut();
      this._emitStatus();
      return { ok: false, error: this._state.lastError, status: this.getStatus() };
    }

    this.syncEscapeShortcut();
    try { this._onRevealIslandFn?.({ reason: 'task_started', taskId, goal }); } catch {}
    const status = this._emitStatus();

    return {
      ok: true,
      taskId,
      provider: providerSelection.provider,
      status,
    };
  }

  steerTask(opts = {}) {
    const language = this._resolveLanguage(opts.language);
    const steerText = String(opts.text ?? opts.goal ?? '').trim();
    const referenceImage = String(opts.referenceImageDataUrl || opts.referenceImage || '').trim();

    if (!steerText && !referenceImage) {
      return {
        ok: false,
        error: this._localize(
          language,
          'Yönlendirme mesajı veya ekran görüntüsü boş olamaz.',
          'Steering instruction or screenshot cannot be empty.'
        ),
        status: this.getStatus(),
      };
    }

    const activeState = this._state.state;
    const activeTaskId = this._state.taskId;
    if (opts.taskId && opts.taskId !== activeTaskId) {
      return { ok: false, error: 'Task is no longer active.', status: this.getStatus() };
    }
    const canSteerLive =
      (activeState === 'running' || activeState === 'awaiting_approval') &&
      Boolean(activeTaskId);

    if (canSteerLive) {
      if (steerText && !referenceImage && PURE_STOP_COMMAND_RE.test(steerText)) {
        return this.stopTask(opts.source || 'user_steer_stop');
      }
      if (activeState === 'awaiting_approval' && steerText && !referenceImage) {
        if (PURE_APPROVE_COMMAND_RE.test(steerText)) {
          return this.resolveApproval({
            taskId: activeTaskId,
            approved: true,
            reason: steerText,
          });
        }
        if (PURE_REJECT_COMMAND_RE.test(steerText)) {
          return this.resolveApproval({
            taskId: activeTaskId,
            approved: false,
            reason: steerText,
          });
        }
      }

      try {
        this._onPrepareDesktopTaskFn?.({
          taskId: activeTaskId,
          goal: steerText || this._state.goal,
          source: opts.source || 'steer',
        });
      } catch {}

      const sent = this._writeToWorker({
        cmd: 'steer_task',
        task_id: activeTaskId,
        text: steerText,
        ...(referenceImage ? { reference_image: referenceImage } : {}),
      });

      if (!sent) {
        return {
          ok: false,
          error: this._localize(
            language,
            'Çalışan ajana yönlendirme iletilemedi.',
            'Could not send steering instruction to active agent.'
          ),
          status: this.getStatus(),
        };
      }

      const preview = steerText.length > 48 ? `${steerText.slice(0, 45)}...` : steerText;
      const steerLabel = preview
        ? this._localize(language, `Yönlendirildi: ${preview}`, `Updated: ${preview}`)
        : this._localize(language, 'Ekran görüntüsü alındı...', 'Screenshot received...');
      // Apply the goal update once, when the worker acknowledges task_steered.
      this._state = {
        ...this._state,
        state: 'running',
        pendingApproval: null,
        stepLabel: steerLabel,
      };
      this.syncEscapeShortcut();
      const status = this._emitStatus();
      return {
        ok: true,
        steered: true,
        taskId: activeTaskId,
        status,
      };
    }

    if (activeState === 'stopping') {
      return {
        ok: false,
        busy: true,
        error: this._localize(
          language,
          'Mevcut görev durduruluyor, bir saniye sonra tekrar gönderin.',
          'Current task is stopping, please resend in a moment.'
        ),
        status: this.getStatus(),
      };
    }

    if (steerText && !referenceImage && PURE_STOP_COMMAND_RE.test(steerText)) {
      return { ok: true, stopped: true, status: this.getStatus() };
    }
    return this.startTask({
      goal: steerText,
      referenceImageDataUrl: referenceImage,
      provider: opts.provider,
      language,
      source: opts.source || 'steer_followup',
    });
  }

  resolveApproval({ taskId, approvalId, approved, reason } = {}) {
    const activeTaskId = this._state.taskId;
    const pending = this._state.pendingApproval;

    // Idempotent handling for rapid double-clicks on an already-resolved approvalId
    if (!pending && approvalId && approvalId === this._lastResolvedApprovalId) {
      return {
        ok: true,
        alreadyResolved: true,
        status: this.getStatus(),
      };
    }

    if (!activeTaskId || !pending) {
      return {
        ok: false,
        error: 'No pending approval request.',
        status: this.getStatus(),
      };
    }
    if (taskId && taskId !== activeTaskId) {
      return {
        ok: false,
        error: 'Task ID mismatch for pending approval.',
        status: this.getStatus(),
      };
    }
    if (approvalId && approvalId !== pending.approvalId) {
      return {
        ok: false,
        error: 'Approval ID mismatch.',
        status: this.getStatus(),
      };
    }

    if (typeof approved !== 'boolean') {
      return { ok: false, error: 'Invalid approval response.', status: this.getStatus() };
    }
    const isApproved = approved;
    const resolvedApprovalId = approvalId || pending.approvalId;
    const sent = this._writeToWorker({
      cmd: 'approval_response',
      task_id: activeTaskId,
      approval_id: resolvedApprovalId,
      approved: isApproved,
      ...(reason ? { reason: String(reason) } : {}),
    });
    if (!sent) {
      return { ok: false, error: 'Could not deliver approval response.', status: this.getStatus() };
    }
    this._lastResolvedApprovalId = resolvedApprovalId;

    this._state = {
      ...this._state,
      state: isApproved ? 'running' : 'stopping',
      pendingApproval: null,
    };
    this.syncEscapeShortcut();
    this._emitNormalizedEvent({
      type: 'approval_resolved',
      taskId: activeTaskId,
      approvalId: resolvedApprovalId,
      approved: isApproved,
    });
    const status = this._emitStatus();

    return {
      ok: true,
      status,
    };
  }

  stopTask(source = 'stop_button') {
    this._clearAbortTimer();
    this.hideHighlight();

    const activeTaskId = this._state.taskId;
    const isActive = ACTIVE_STATES.has(this._state.state);

    if (!isActive || !activeTaskId) {
      this._forceUnregisterEscape();
      return { ok: true, status: this.getStatus() };
    }

    this._state = {
      ...this._state,
      state: 'stopping',
      pendingApproval: null,
    };
    this._forceUnregisterEscape();
    this._emitStatus();

    const sent = this._writeToWorker({
      cmd: 'abort',
      task_id: activeTaskId,
      source: String(source || 'stop_button'),
    });

    const proc = this._proc;
    if (!sent && proc) {
      this._proc = null;
      this._workerReady = false;
      this._stoppingWorker = false;
      this._state = {
        ...this._state,
        state: 'stopped',
        taskId: null,
        pendingApproval: null,
        lastSummary: String(source || 'stop_button'),
      };
      try { proc.kill?.(); } catch {}
      this._emitNormalizedEvent({
        type: 'task_stopped',
        taskId: activeTaskId,
        source: String(source || 'stop_button'),
        reason: 'Worker aborted',
      });
      return { ok: true, status: this._emitStatus() };
    }

    if (proc) {
      this._abortTimer = setTimeout(() => {
        this._abortTimer = null;
        if (this._state.state === 'stopping' && this._state.taskId === activeTaskId) {
          this._proc = null;
          this._workerReady = false;
          this._stoppingWorker = false;
          this._state = {
            ...this._state,
            state: 'stopped',
            taskId: null,
            pendingApproval: null,
            lastSummary: 'Force stopped after abort timeout',
          };
          this._forceUnregisterEscape();
          try { proc.kill?.(); } catch {}
          this._emitNormalizedEvent({
            type: 'task_stopped',
            taskId: activeTaskId,
            source: String(source || 'stop_button'),
            reason: 'Abort timeout fallback kill',
          });
          this._emitStatus();
        }
      }, this._abortTimeoutMs);
    }

    return { ok: true, status: this.getStatus() };
  }

  abortOnPowerPause() {
    this._forceUnregisterEscape();
    this.hideHighlight();
    if (ACTIVE_STATES.has(this._state.state)) {
      return this.stopTask('power_pause');
    }
    return { ok: true, status: this.getStatus() };
  }

  setAgentMode(enabled) {
    this._state = {
      ...this._state,
      agentModeEnabled: Boolean(enabled),
    };
    this._emitStatus();
    return {
      ok: true,
      agentModeEnabled: this._state.agentModeEnabled,
    };
  }

  ping() {
    return this._writeToWorker({ cmd: 'ping' });
  }

  stop() {
    this._stoppingWorker = true;
    this._clearAbortTimer();
    this._forceUnregisterEscape();
    this._highlight.destroy();

    if (!this._proc) {
      this._stoppingWorker = false;
      if (ACTIVE_STATES.has(this._state.state)) {
        this._state = {
          ...this._state,
          state: 'stopped',
          taskId: null,
          pendingApproval: null,
        };
        this._emitStatus();
      }
      return Promise.resolve(true);
    }

    const proc = this._proc;
    const activeTaskId = this._state.taskId;

    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this._proc = null;
        this._workerReady = false;
        this._stoppingWorker = false;
        resolve(true);
      };

      const timer = setTimeout(() => {
        try { proc.kill?.(); } catch {}
        finish();
      }, this._abortTimeoutMs);

      proc.once?.('exit', () => {
        clearTimeout(timer);
        finish();
      });

      if (activeTaskId) {
        this._writeToWorker({ cmd: 'abort', task_id: activeTaskId, source: 'app_quit' });
      }
      const sent = this._writeToWorker({ cmd: 'shutdown' });
      if (!sent) {
        clearTimeout(timer);
        try { proc.kill?.(); } catch {}
        finish();
      }
    });
  }
}

module.exports = {
  OperatorBridge,
  computeHighlightDipBounds,
  normalizeOperatorProvider,
  resolveOperatorPaths,
  resolveHighlightAppearance,
  buildHighlightHtml,
  DEFAULT_OPERATOR_STATUS,
};
