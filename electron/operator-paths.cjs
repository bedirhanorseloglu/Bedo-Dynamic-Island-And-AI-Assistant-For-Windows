const fs = require('fs');
const path = require('path');
const { getAvailablePythonExe } = require('./python-bootstrap.cjs');
const { resolveBedoPaths } = require('./bedo-service.cjs');

const ACTIVE_STATES = new Set(['running', 'awaiting_approval', 'stopping']);

const PURE_STOP_COMMAND_RE =
  /^\s*(?:lütfen\s+|please\s+)?(?:dur|durdur|iptal|iptal\s+et|vazgeç|vazgec|bırak|birak|kes|stop|cancel|abort|halt)[.!?]*\s*$/i;

const PURE_APPROVE_COMMAND_RE =
  /^\s*(?:lütfen\s+|please\s+)?(?:onayla|onaylıyorum|onayliyorum|evet|evet\s+onayla|evet\s+yap|tamam|tamam\s+yap|olur|yap|yapabilirsin|devam|devam\s+et|izin\s+ver|izin\s+veriyorum|kabul|peki|ok|okay|yes|yep|sure|approve|approved|confirm|confirmed|proceed|go\s+ahead|do\s+it|allow)[.!?]*\s*$/i;

const PURE_REJECT_COMMAND_RE =
  /^\s*(?:lütfen\s+|please\s+)?(?:reddet|reddediyorum|hayır|hayir|yok|yapma|sakın|sakin|izin\s+verme|istemiyorum|no|nope|reject|deny|don'?t|do\s+not)[.!?]*\s*$/i;

const DEFAULT_OPERATOR_STATUS = Object.freeze({
  available: true,
  state: 'idle',
  taskId: null,
  goal: '',
  stepIndex: 0,
  maxSteps: 18,
  stepLabel: '',
  strategy: null,
  pendingApproval: null,
  agentModeEnabled: false,
  lastSummary: '',
  lastError: null,
});

function normalizeOperatorProvider(provider) {
  const raw = String(provider || '').trim().toLowerCase();
  if (raw === 'claude' || raw === 'anthropic') return 'anthropic';
  if (raw === 'codex' || raw === 'gpt' || raw === 'openai') return 'openai';
  return 'gemini';
}

function resolveOperatorPaths({ customProjectDir, userDataDir, resolvePythonFn, resolvePathsFn } = {}) {
  if (typeof resolvePathsFn === 'function') {
    const custom = resolvePathsFn(customProjectDir);
    if (custom && typeof custom === 'object') {
      const projectDir = custom.projectDir || customProjectDir || path.join(__dirname, 'bedo-runtime');
      let pythonExe = custom.pythonExe || '';
      if (!pythonExe && typeof resolvePythonFn === 'function') {
        pythonExe = resolvePythonFn(userDataDir) || '';
      }
      const pyRunner = path.join(projectDir, 'operator', 'runner.py');
      const pycRunner = path.join(projectDir, 'operator', 'runner.pyc');
      const runnerScript = custom.runnerScript || (fs.existsSync(pyRunner) ? pyRunner : pycRunner);
      const available = custom.available !== undefined
        ? Boolean(custom.available)
        : Boolean(pythonExe && fs.existsSync(pythonExe) && runnerScript && fs.existsSync(runnerScript));
      return {
        projectDir,
        pythonExe,
        runnerScript,
        available,
      };
    }
  }

  const hasOperatorRunner = (dir) => Boolean(
    dir && (
      fs.existsSync(path.join(dir, 'operator', 'runner.py')) ||
      fs.existsSync(path.join(dir, 'operator', 'runner.pyc'))
    )
  );

  const bedoPaths = resolveBedoPaths(customProjectDir);
  const projectDir = hasOperatorRunner(customProjectDir)
    ? customProjectDir
    : (bedoPaths.projectDir || customProjectDir || path.join(__dirname, 'bedo-runtime'));
  const bootstrapPython = typeof resolvePythonFn === 'function'
    ? resolvePythonFn(userDataDir)
    : getAvailablePythonExe(userDataDir);

  const customVenvPython = projectDir ? path.join(projectDir, 'venv', 'Scripts', 'python.exe') : '';
  const pythonExe = (bootstrapPython && fs.existsSync(bootstrapPython))
    ? bootstrapPython
    : (customVenvPython && fs.existsSync(customVenvPython))
      ? customVenvPython
      : (bedoPaths.pythonExe || '');

  const pyRunner = path.join(projectDir, 'operator', 'runner.py');
  const pycRunner = path.join(projectDir, 'operator', 'runner.pyc');
  const runnerScript = fs.existsSync(pyRunner) ? pyRunner : pycRunner;

  return {
    projectDir,
    pythonExe,
    runnerScript,
    available: Boolean(pythonExe && fs.existsSync(pythonExe) && fs.existsSync(runnerScript)),
  };
}

module.exports = {
  ACTIVE_STATES,
  DEFAULT_OPERATOR_STATUS,
  PURE_APPROVE_COMMAND_RE,
  PURE_REJECT_COMMAND_RE,
  PURE_STOP_COMMAND_RE,
  normalizeOperatorProvider,
  resolveOperatorPaths,
};
