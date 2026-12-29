'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function createAiHistoryLoader({
  getLocalAgentHistory = () => ({}),
  setLocalAgentHistory = () => {},
  onHistoryUpdate = null,
} = {}) {
  function formatHHMMFromDate(d) {
    if (!d || isNaN(d.getTime())) return '02:49';
    return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }

  function readLastBytesSync(filePath, maxBytes = 49152) {
    try {
      const fd = fs.openSync(filePath, 'r');
      const stat = fs.fstatSync(fd);
      const length = Math.min(stat.size, maxBytes);
      const position = Math.max(0, stat.size - length);
      const buf = Buffer.alloc(length);
      fs.readSync(fd, buf, 0, length, position);
      fs.closeSync(fd);
      return buf.toString('utf8');
    } catch {
      return '';
    }
  }

  let lastAiHistorySignature = '';

  function computeAiHistorySignature() {
    const parts = [];
    const checkFile = (p) => {
      try {
        const st = fs.statSync(p);
        parts.push(`${p}:${st.mtimeMs}:${st.size}`);
      } catch {
        parts.push(`${p}:0`);
      }
    };
    checkFile(path.join(os.homedir(), '.codex', '.codex-global-state.json'));
    checkFile(path.join(os.homedir(), '.codex', 'session_index.jsonl'));
    checkFile(path.join(os.homedir(), '.claude', 'history.jsonl'));
    return parts.join('|');
  }

  function loadLocalAiHistory({ force = false } = {}) {
    const sig = computeAiHistorySignature();
    if (!force && sig === lastAiHistorySignature && (getLocalAgentHistory()?.jobsToday || 0) > 0) {
      return getLocalAgentHistory();
    }
    lastAiHistorySignature = sig;

    const codexJobs = [];
    const claudeJobs = [];
    const geminiJobs = [];
    const antigravityJobs = [];
    let todayCount = 0;
    const todayStr = new Date().toDateString();

    // 1. Read ~/.codex/.codex-global-state.json for exact recent prompts
    try {
      const codexStatePath = path.join(os.homedir(), '.codex', '.codex-global-state.json');
      if (fs.existsSync(codexStatePath)) {
        const raw = JSON.parse(fs.readFileSync(codexStatePath, 'utf8'));
        const atomState = raw['electron-persisted-atom-state'] || {};
        const promptHist = atomState['prompt-history'] || {};
        const activityTimes = atomState['thread-user-activity-times-v1'] || {};

        const seenPrompts = new Set();
        const threadEntries = Object.entries(promptHist).filter(([k]) => k !== 'global');
        for (const [threadId, items] of threadEntries.reverse()) {
          if (!Array.isArray(items)) continue;
          const tsKey = Object.keys(activityTimes).find((k) => k.includes(threadId));
          const tsMs = tsKey ? activityTimes[tsKey] : Date.now();
          const timeStr = formatHHMMFromDate(new Date(tsMs));
          for (let i = items.length - 1; i >= 0; i--) {
            const text = (items[i]?.markdown || '').trim();
            if (text && !seenPrompts.has(text)) {
              seenPrompts.add(text);
              codexJobs.push({
                id: `codex_${threadId}_${i}`,
                threadId,
                agent: 'Codex',
                title: text,
                time: timeStr,
                timestamp: tsMs,
                status: 'done',
              });
            }
          }
        }
      }
    } catch {}

    // 2. Also read ~/.codex/session_index.jsonl (fast tail read)
    try {
      const sessionIdxPath = path.join(os.homedir(), '.codex', 'session_index.jsonl');
      if (fs.existsSync(sessionIdxPath)) {
        const lines = readLastBytesSync(sessionIdxPath, 16384)
          .split(/\r?\n/)
          .filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          try {
            const item = JSON.parse(lines[i]);
            const dt = item.updated_at ? new Date(item.updated_at) : new Date();
            if (dt.toDateString() === todayStr) todayCount++;
            if (item.thread_name && codexJobs.length < 8) {
              const exists = codexJobs.some((j) => j.title === item.thread_name);
              if (!exists) {
                codexJobs.push({
                  id: `codex_idx_${item.id || i}`,
                  agent: 'Codex',
                  title: item.thread_name,
                  time: formatHHMMFromDate(dt),
                  timestamp: dt.getTime(),
                  status: 'done',
                });
              }
            }
          } catch {}
        }
      }
    } catch {}

    // 3. Read ~/.claude/history.jsonl for real Claude Code prompts (fast tail read)
    try {
      const claudeHistPath = path.join(os.homedir(), '.claude', 'history.jsonl');
      if (fs.existsSync(claudeHistPath)) {
        const lines = readLastBytesSync(claudeHistPath, 32768)
          .split(/\r?\n/)
          .filter(Boolean);
        const seenClaude = new Set();
        for (let i = lines.length - 1; i >= 0; i--) {
          try {
            const entry = JSON.parse(lines[i]);
            const text = (entry.display || '').trim();
            if (!text || text.startsWith('/')) continue;
            const dt = entry.timestamp ? new Date(entry.timestamp) : new Date();
            if (dt.toDateString() === todayStr) todayCount++;
            if (!seenClaude.has(text) && claudeJobs.length < 10) {
              seenClaude.add(text);
              claudeJobs.push({
                id: `claude_${entry.timestamp || i}`,
                agent: 'Claude',
                title: text,
                time: formatHHMMFromDate(dt),
                timestamp: dt.getTime(),
                status: 'done',
              });
            }
          } catch {}
        }
      }
    } catch {}

    // 4. Read Antigravity App and standalone IDE transcripts.
    try {
      const brainDirs = [
        { path: path.join(os.homedir(), '.gemini', 'antigravity', 'brain'), agent: 'Antigravity' },
        { path: path.join(os.homedir(), '.gemini', 'antigravity-ide', 'brain'), agent: 'Antigravity IDE' },
      ];
      const seenAg = new Set();
      for (const brain of brainDirs) {
        if (!fs.existsSync(brain.path)) continue;
        const dirs = fs.readdirSync(brain.path, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => ({ ...entry, mtime: fs.statSync(path.join(brain.path, entry.name)).mtimeMs }))
          .sort((a, b) => b.mtime - a.mtime)
          .slice(0, 8);
        for (const d of dirs) {
          const tPath = path.join(brain.path, d.name, '.system_generated', 'logs', 'transcript.jsonl');
          if (fs.existsSync(tPath)) {
            try {
              const lines = readLastBytesSync(tPath, 131072).split(/\r?\n/).filter(Boolean);
              for (let i = lines.length - 1; i >= 0; i--) {
                const line = lines[i];
                if (line.includes('USER_REQUEST') || line.includes('"USER_INPUT"')) {
                  const parsed = JSON.parse(line);
                  const content = parsed.content || '';
                  const m = content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
                  const reqText = (m ? m[1] : content).trim().replace(/\r?\n/g, ' ').slice(0, 120);
                  if (reqText && !seenAg.has(reqText)) {
                    seenAg.add(reqText);
                    const dt = parsed.created_at ? new Date(parsed.created_at) : new Date(d.mtime || Date.now());
                    if (dt.toDateString() === todayStr) todayCount++;
                    antigravityJobs.push({
                      id: `ag_${d.name}_${antigravityJobs.length}`,
                      conversationId: d.name,
                      agent: brain.agent,
                      title: reqText,
                      time: formatHHMMFromDate(dt),
                      timestamp: dt.getTime(),
                      status: 'done',
                    });
                    break;
                  }
                }
              }
            } catch {}
          }
        }
      }
    } catch {}

    // 5. Read Gemini CLI history / sessions
    try {
      const geminiHistDir = path.join(os.homedir(), '.gemini', 'history');
      if (fs.existsSync(geminiHistDir)) {
        const entries = fs.readdirSync(geminiHistDir, { withFileTypes: true })
          .filter(e => e.isDirectory())
          .map(e => ({
            name: e.name,
            time: fs.statSync(path.join(geminiHistDir, e.name)).mtimeMs,
          }))
          .sort((a, b) => b.time - a.time)
          .slice(0, 8);

        for (const e of entries) {
          const dt = new Date(e.time);
          if (dt.toDateString() === todayStr) todayCount++;
          geminiJobs.push({
            id: `gemini_${e.name}`,
            agent: 'Gemini',
            title: `Gemini CLI Session: ${e.name.length > 16 ? e.name.slice(0, 14) + '...' : e.name}`,
            time: formatHHMMFromDate(dt),
            timestamp: dt.getTime(),
            status: 'done',
          });
        }
      }
    } catch {}

    const nextHistory = {
      codexJobs: codexJobs.slice(0, 10),
      claudeJobs: claudeJobs.slice(0, 10),
      geminiJobs: geminiJobs.slice(0, 10),
      antigravityJobs: antigravityJobs.slice(0, 10),
      jobsToday: todayCount || (codexJobs.length + claudeJobs.length + geminiJobs.length + antigravityJobs.length),
    };

    setLocalAgentHistory(nextHistory);
    if (typeof onHistoryUpdate === "function") onHistoryUpdate(nextHistory);
    return nextHistory;
  }


  return { loadLocalAiHistory, computeAiHistorySignature, formatHHMMFromDate };
}

module.exports = { createAiHistoryLoader };
