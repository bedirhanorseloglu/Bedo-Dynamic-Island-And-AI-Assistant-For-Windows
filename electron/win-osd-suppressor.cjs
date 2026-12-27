'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

function resolveWorkerScriptPath() {
  const unpacked = path.join(__dirname, 'win-osd-suppressor-worker.ps1').replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(unpacked)) return unpacked;
  return path.join(__dirname, 'win-osd-suppressor-worker.ps1');
}

function defaultSpawnWorker() {
  if (process.platform !== 'win32') return null;
  const scriptPath = resolveWorkerScriptPath();
  return spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
  );
}

function createWindowsOsdSuppressor(options = {}) {
  const spawnWorker = options.spawnWorker || defaultSpawnWorker;
  const onStatusChange = typeof options.onStatusChange === 'function' ? options.onStatusChange : null;
  const onKeyAction = typeof options.onKeyAction === 'function' ? options.onKeyAction : null;
  const isSupported =
    typeof options.supported === 'boolean' ? options.supported : process.platform === 'win32';

  let workerProc = null;
  let active = false;
  let interceptedCount = 0;
  let lastError = '';
  let stdoutBuffer = '';

  function getStatusSync() {
    return {
      supported: isSupported,
      active,
      interceptedCount,
      error: lastError,
    };
  }

  function emitStatus() {
    if (onStatusChange) {
      try {
        onStatusChange(getStatusSync());
      } catch {}
    }
  }

  function start() {
    if (!isSupported) {
      active = false;
      return Promise.resolve(getStatusSync());
    }
    if (workerProc && active) {
      return Promise.resolve(getStatusSync());
    }

    lastError = '';
    stdoutBuffer = '';

    try {
      const proc = spawnWorker();
      if (!proc) {
        active = false;
        return Promise.resolve(getStatusSync());
      }
      workerProc = proc;
      active = true;
      emitStatus();

      proc.stdout?.on('data', (chunk) => {
        stdoutBuffer += chunk.toString('utf8');
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('{')) continue;
          try {
            const parsed = JSON.parse(line);
            if (typeof parsed.action === 'string' && parsed.action) {
              interceptedCount += 1;
              if (onKeyAction) {
                try {
                  onKeyAction(parsed.action);
                } catch {}
              }
              continue;
            }
            if (typeof parsed.error === 'string' && parsed.error) {
              lastError = parsed.error;
            }
            if (typeof parsed.active === 'boolean') {
              active = parsed.active;
            }
            emitStatus();
          } catch {}
        }
      });

      proc.stderr?.on('data', (chunk) => {
        const msg = chunk.toString('utf8').trim();
        if (msg && !msg.startsWith('#< CLIXML')) {
          lastError = msg.slice(0, 300);
        }
      });

      proc.on('error', (err) => {
        lastError = err?.message || String(err);
        workerProc = null;
        active = false;
        emitStatus();
      });

      proc.on('close', () => {
        if (workerProc === proc) {
          workerProc = null;
          active = false;
          emitStatus();
        }
      });
    } catch (err) {
      lastError = err?.message || String(err);
      workerProc = null;
      active = false;
      emitStatus();
    }

    return Promise.resolve(getStatusSync());
  }

  function stop() {
    const proc = workerProc;
    workerProc = null;
    active = false;

    if (!proc) {
      emitStatus();
      return Promise.resolve(getStatusSync());
    }

    try {
      proc.stdin?.on?.('error', () => {});
      proc.stdin?.write('stop\n');
      proc.stdin?.end();
    } catch {}

    const killTimer = setTimeout(() => {
      try {
        proc.kill();
      } catch {}
    }, 1200);
    if (killTimer.unref) killTimer.unref();

    proc.once?.('close', () => clearTimeout(killTimer));
    emitStatus();
    return Promise.resolve(getStatusSync());
  }

  function syncWithSettings(settings = {}) {
    if (settings.suppressWindowsOsd) {
      return start();
    }
    return stop();
  }

  return {
    start,
    stop,
    syncWithSettings,
    getStatus: () => Promise.resolve(getStatusSync()),
    getStatusSync,
  };
}

module.exports = {
  createWindowsOsdSuppressor,
};
