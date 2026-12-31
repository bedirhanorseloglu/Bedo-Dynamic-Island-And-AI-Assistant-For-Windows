'use strict';

const fs = require('node:fs/promises');
const { isDeepStrictEqual } = require('node:util');
const os = require('os');
const path = require('path');

function createAiHistoryLoader({
  getLocalAgentHistory = () => ({}),
  setLocalAgentHistory = () => {},
  onHistoryUpdate = null,
  home = os.homedir(),
  io = fs,
} = {}) {
  const formatter = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
  function formatHHMMFromDate(d) {
    if (!d || isNaN(d.getTime())) return '02:49';
    return formatter.format(d);
  }

  async function readTail(filePath, maxBytes) {
    const file = await io.open(filePath, 'r');
    try {
      const { size } = await file.stat();
      const length = Math.min(size, maxBytes);
      const buf = Buffer.alloc(length);
      const { bytesRead } = await file.read(buf, 0, length, size - length);
      return buf.toString('utf8', 0, bytesRead);
    } finally {
      await file.close();
    }
  }

  async function recentDirs(root) {
    const dirs = (await io.readdir(root, { withFileTypes: true })).filter(e => e.isDirectory());
    const recent = [];
    // Bound outstanding disk work even with thousands of old sessions.
    for (let i = 0; i < dirs.length; i += 4) {
      const batch = await Promise.all(dirs.slice(i, i + 4).map(async ({ name }) => {
        const st = await io.stat(path.join(root, name)).catch(() => null);
        return st && { name, mtime: st.mtimeMs };
      }));
      recent.push(...batch.filter(Boolean));
      recent.sort((a, b) => b.mtime - a.mtime);
      recent.length = Math.min(8, recent.length);
    }
    return recent;
  }

  const files = [
    path.join(home, '.codex', '.codex-global-state.json'),
    path.join(home, '.codex', 'session_index.jsonl'),
    path.join(home, '.claude', 'history.jsonl'),
    path.join(home, '.gemini', 'antigravity', 'brain'),
    path.join(home, '.gemini', 'antigravity-ide', 'brain'),
    path.join(home, '.gemini', 'history'),
  ];
  let signature;
  let pending;

  async function computeAiHistorySignature() {
    const parts = await Promise.all(files.map(async file => {
      try {
        const st = await io.stat(file);
        return [st.mtimeMs, st.size];
      } catch { return null; }
    }));
    return { parts, day: new Date().toDateString() };
  }

  function loadLocalAiHistory({ force = false } = {}) {
    if (!pending) pending = refresh(force).finally(() => { pending = null; });
    return pending;
  }

  async function refresh(force) {
    const sig = await computeAiHistorySignature();
    if (!force && isDeepStrictEqual(signature, sig)) return getLocalAgentHistory();
    const previous = getLocalAgentHistory();
    const initialCount = previous?.jobsToday || 0;
    let retry = false;
    const codexJobs = [];
    let extraCodexJobs = 0;
    const claudeJobs = [];
    const geminiJobs = [];
    const antigravityJobs = [];
    let todayCount = 0;
    const todayStr = sig.day;

    // 1. Read ~/.codex/.codex-global-state.json for exact recent prompts
    try {
      if (sig.parts[0]) {
        const raw = JSON.parse(await io.readFile(files[0], 'utf8'));
        const atomState = raw['electron-persisted-atom-state'] || {};
        const promptHist = atomState['prompt-history'] || {};
        const activityTimes = atomState['thread-user-activity-times-v1'] || {};

        const activityKeys = Object.keys(activityTimes);
        const seenPrompts = new Set();
        const threadEntries = Object.entries(promptHist).filter(([k]) => k !== 'global');
        for (const [threadId, items] of threadEntries.reverse()) {
          if (!Array.isArray(items)) continue;
          let tsMs;
          let timeStr;
          for (let i = items.length - 1; i >= 0; i--) {
            const text = (items[i]?.markdown || '').trim();
            if (text && !seenPrompts.has(text)) {
              seenPrompts.add(text);
              if (codexJobs.length >= 10) {
                extraCodexJobs++;
                continue;
              }
              if (!timeStr) {
                const tsKey = activityKeys.find((k) => k.includes(threadId));
                tsMs = tsKey ? activityTimes[tsKey] : Date.now();
                timeStr = formatHHMMFromDate(new Date(tsMs));
              }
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
    } catch { retry = true; }

    // 2. Also read ~/.codex/session_index.jsonl (fast tail read)
    try {
      if (sig.parts[1]) {
        const lines = (await readTail(files[1], 16384))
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
    } catch { retry = true; }

    // 3. Read ~/.claude/history.jsonl for real Claude Code prompts (fast tail read)
    try {
      if (sig.parts[2]) {
        const lines = (await readTail(files[2], 32768))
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
    } catch { retry = true; }

    // 4. Read Antigravity App and standalone IDE transcripts.
    try {
      const brainDirs = [
        { index: 3, agent: 'Antigravity' },
        { index: 4, agent: 'Antigravity IDE' },
      ];
      const seenAg = new Set();
      for (const brain of brainDirs) {
        if (!sig.parts[brain.index]) continue;
        const dirs = await recentDirs(files[brain.index]);
        for (const d of dirs) {
          const tPath = path.join(files[brain.index], d.name, '.system_generated', 'logs', 'transcript.jsonl');
          try {
            const lines = (await readTail(tPath, 131072)).split(/\r?\n/).filter(Boolean);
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
    } catch { retry = true; }

    // 5. Read Gemini CLI history / sessions
    try {
      if (sig.parts[5]) {
        const entries = await recentDirs(files[5]);
        for (const e of entries) {
          const dt = new Date(e.mtime);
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
    } catch { retry = true; }

    const nextHistory = {
      codexJobs: codexJobs.slice(0, 10),
      claudeJobs: claudeJobs.slice(0, 10),
      geminiJobs: geminiJobs.slice(0, 10),
      antigravityJobs: antigravityJobs.slice(0, 10),
      jobsToday: todayCount || (codexJobs.length + extraCodexJobs + claudeJobs.length + geminiJobs.length + antigravityJobs.length),
    };

    // Live agent events can arrive while the disk reads are in progress.
    nextHistory.jobsToday += Math.max(0, (getLocalAgentHistory()?.jobsToday || 0) - initialCount);
    signature = retry ? undefined : sig;
    if (isDeepStrictEqual(previous, nextHistory)) return previous;
    setLocalAgentHistory(nextHistory);
    if (typeof onHistoryUpdate === "function") onHistoryUpdate(nextHistory);
    return nextHistory;
  }


  return { loadLocalAiHistory, computeAiHistorySignature, formatHHMMFromDate };
}

module.exports = { createAiHistoryLoader };
