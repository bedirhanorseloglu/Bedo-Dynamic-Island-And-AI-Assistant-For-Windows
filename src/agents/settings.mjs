export const providers = [
  { id: 'codex', name: 'Codex', hook: '~/.codex/hooks.json', api: 'openai', url: 'https://platform.openai.com/api-keys' },
  { id: 'antigravity', name: 'Antigravity', hook: '~/.gemini/config/hooks.json' },
  { id: 'claude', name: 'Claude Code', hook: '~/.claude/settings.json', api: 'claude', url: 'https://console.anthropic.com/settings/keys' },
  { id: 'gemini', name: 'Gemini CLI', api: 'gemini', url: 'https://aistudio.google.com/app/apikey' },
];

export function connectionState(provider, status) {
  if (!provider.hook) return 'local';
  if (status[provider.id + 'Connected']) return 'connected';
  return status[provider.id + 'Installed'] ? 'available' : 'missing';
}

export function recentJobs(history) {
  return providers.flatMap(({ id, name }) => {
    const jobs = history?.[id + 'Jobs'];
    if (!Array.isArray(jobs)) return [];
    return jobs.filter(Boolean).map(job => ({ ...job, agent: job.agent || name, provider: id }));
  }).sort((a, b) =>
    (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0) ||
    String(b.time || '').localeCompare(String(a.time || ''))
  ).slice(0, 4);
}
