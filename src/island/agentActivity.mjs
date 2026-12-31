export const AGENT_TIMEOUT_MS = 10 * 60 * 1000;

function agentName(agent) {
  const name = String(agent || '').trim().toLowerCase();
  if (name === 'claude code') return 'claude';
  if (name === 'antigravity ide') return 'antigravity';
  return name;
}

export function directAgentTask(provider, id) {
  const agent = agentName(provider);
  if (!['codex', 'claude', 'antigravity'].includes(agent)) return null;
  return { agent, sessionId: 'direct:' + id, type: 'working' };
}

export function updateAgentActivity(sessions, { event, now }) {
  const next = new Map([...sessions].filter(([, deadline]) => deadline > now));
  if (!event) return next;

  const key = JSON.stringify([agentName(event.agent), event.sessionId || '']);
  if (['thinking', 'working', 'approval'].includes(event.type)) {
    next.set(key, now + AGENT_TIMEOUT_MS);
  } else if (['done', 'error', 'interrupted', 'cancelled'].includes(event.type)) {
    next.delete(key);
  }
  return next;
}
