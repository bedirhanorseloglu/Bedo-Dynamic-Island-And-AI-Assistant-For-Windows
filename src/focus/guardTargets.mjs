export const guardSites = ['YouTube', 'TikTok', 'Instagram', 'X', 'Reddit', 'Facebook', 'Netflix', 'Twitch', 'Discord'];

export function uniqueTargets(names) {
  const unique = new Map();
  for (const name of names) {
    const value = String(name ?? '').trim();
    if (value && !unique.has(value.toLowerCase())) unique.set(value.toLowerCase(), value);
  }
  return [...unique.values()];
}

export function guardTerms(text) {
  return uniqueTargets(String(text || '').split(',')).filter(name => name.length >= 2);
}

export function toggleGuardTarget(names, target) {
  const next = names.filter(name => name.toLowerCase() !== target.toLowerCase());
  return next.length === names.length ? [...names, target] : next;
}
