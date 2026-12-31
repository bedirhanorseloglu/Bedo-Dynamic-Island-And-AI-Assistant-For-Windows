export const providers = [
  { id: 'codex', label: 'Codex' },
  { id: 'claude', label: 'Claude Code' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'gemini', label: 'Gemini' },
];

export function homeActivity(history, now) {
  const jobs = providers.flatMap(({ id, label }) => {
    const rows = history?.[id + 'Jobs'];
    return Array.isArray(rows) ? rows.filter(Boolean).map(job => ({
      ...job, provider: id, agent: job.agent || label,
      timestamp: Number.isFinite(job.timestamp) ? job.timestamp : null,
    })) : [];
  }).sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));

  const days = new Set();
  let completed = 0;
  for (const job of jobs) {
    if (job.status !== 'done' || !job.timestamp || job.timestamp > now.getTime()) continue;
    const day = new Date(job.timestamp).toDateString();
    days.add(day);
    if (day === now.toDateString()) completed++;
  }
  const cursor = new Date(now);
  let streak = 0;
  while (days.has(cursor.toDateString())) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { jobs, completed, streak };
}

export function searchActivity(jobs, query) {
  const normalize = text => String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
  const term = normalize(query.trim());
  return term ? jobs.filter(job => normalize([job.title, job.agent, job.provider].join(' ')).includes(term)) : jobs;
}
