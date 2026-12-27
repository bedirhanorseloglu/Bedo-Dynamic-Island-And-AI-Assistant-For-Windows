'use strict';

const VALID_MODES = new Set(['summary', 'polish', 'actions']);

function normalizeMode(mode) {
  const m = String(mode || 'summary').trim().toLowerCase();
  if (VALID_MODES.has(m)) return m;
  if (m === 'rewrite' || m === 'format' || m === 'clean') return 'polish';
  if (m === 'tasks' || m === 'todo' || m === 'checklist') return 'actions';
  return 'summary';
}

function selectNoteAiProvider({ userSettings = {}, env = process.env, calls = {} } = {}) {
  const candidates = [
    {
      id: 'gemini',
      label: 'Gemini',
      enabled: userSettings.geminiEnabled !== false,
      key: String(userSettings.geminiApiKey || env.GEMINI_API_KEY || '').trim(),
      call: calls.gemini,
    },
    {
      id: 'openai',
      label: 'OpenAI',
      enabled: userSettings.codexEnabled !== false,
      key: String(userSettings.codexApiKey || userSettings.openaiApiKey || env.OPENAI_API_KEY || '').trim(),
      call: calls.openai,
    },
    {
      id: 'claude',
      label: 'Claude',
      enabled: userSettings.claudeEnabled !== false,
      key: String(userSettings.claudeApiKey || env.ANTHROPIC_API_KEY || '').trim(),
      call: calls.claude,
    },
  ];

  // Prefer the user's selected provider if it has a key and is enabled
  const preferred = String(userSettings.defaultProvider || userSettings.selectedProvider || '').toLowerCase();
  if (preferred) {
    const match = candidates.find(
      (c) =>
        c.enabled &&
        c.key &&
        typeof c.call === 'function' &&
        (c.id === preferred || (preferred.includes('codex') && c.id === 'openai') || preferred.includes(c.id)),
    );
    if (match) return match;
  }

  return candidates.find((c) => c.enabled && c.key && typeof c.call === 'function') || null;
}

function buildNotePrompt(rawText, mode = 'summary', langHint = 'en') {
  const safeMode = normalizeMode(mode);
  const text = String(rawText || '').trim();
  const isTurkish =
    String(langHint || '').toLowerCase().startsWith('tr') ||
    (/[çğıöşüÇĞİÖŞÜ]/.test(text) && text.length > 10);
  const languageInstruction = isTurkish
    ? 'Write the output strictly in Turkish.'
    : 'Write the output in the exact same language as the input note.';

  const commonRules = [
    'You are an editorial writing assistant inside a minimalist Apple-style Notes app.',
    'Do not use emojis, sparkles, markdown code fences, bold (**), or preamble like "Here is the summary:".',
    'Stay strictly faithful to facts in the note. Never invent dates, numbers, or details.',
    languageInstruction,
  ].join(' ');

  if (safeMode === 'polish') {
    return [
      commonRules,
      'Rewrite the note so it is crisp, clear, and well-structured.',
      'Output format:',
      '- First line: a concise, clear title (no prefix, max 8 words).',
      '- Second line: blank.',
      '- Remaining lines: clean, easy-to-read rewritten prose (or short bullet lines starting with "- " if the note is list-like).',
      '',
      'NOTE:',
      text,
    ].join('\n');
  }

  if (safeMode === 'actions') {
    return [
      commonRules,
      'Extract concrete, actionable follow-ups or key takeaways as short verb-led bullet items.',
      'Output 2 to 5 lines, each starting with "- ". Keep each line under 16 words.',
      'If there are no explicit tasks, turn the main key points into concise review bullets starting with "- ".',
      '',
      'NOTE:',
      text,
    ].join('\n');
  }

  // Default: 'summary'
  return [
    commonRules,
    'Distill the note into a sharp, high-clarity summary.',
    'Output format:',
    '- First line: one crisp headline sentence capturing the core takeaway (max 14 words, no bullet).',
    '- Next 2 to 4 lines: concise key points starting with "- " (keep exact numbers, names, and dates).',
    '',
    'NOTE:',
    text,
  ].join('\n');
}

function parseNoteAiOutput(rawOutput, mode = 'summary') {
  const safeMode = normalizeMode(mode);
  const cleaned = String(rawOutput || '')
    .replace(/^```[\w-]*\s*/i, '')
    .replace(/```$/i, '')
    .replace(/\*\*/g, '')
    .replace(/[✨]/g, '')
    .trim();

  if (!cleaned) {
    return { headline: '', bullets: [], formattedText: '' };
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (safeMode === 'actions') {
    const bullets = lines
      .map((l) => l.replace(/^[-•*]\s*/, '').replace(/^\[\s?[xX]?\s?\]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 6);
    return {
      headline: '',
      bullets,
      formattedText: bullets.map((b) => `- ${b}`).join('\n'),
    };
  }

  if (safeMode === 'polish') {
    const headline = lines[0].replace(/^#+\s*/, '').replace(/^[-•*]\s*/, '').trim();
    const rest = lines.slice(1).join('\n').trim();
    return {
      headline,
      bullets: [],
      formattedText: rest ? `${headline}\n${rest}` : headline,
    };
  }

  // summary mode
  let headline = '';
  const bullets = [];
  for (const line of lines) {
    if (/^[-•*]\s+/.test(line)) {
      const item = line.replace(/^[-•*]\s+/, '').trim();
      if (item) bullets.push(item);
    } else if (!headline) {
      headline = line.replace(/^#+\s*/, '').trim();
    } else {
      bullets.push(line);
    }
  }
  const cappedBullets = bullets.slice(0, 5);
  const formattedText = [headline, ...cappedBullets.map((b) => `- ${b}`)].filter(Boolean).join('\n');
  return { headline, bullets: cappedBullets, formattedText };
}

async function transformNoteWithAi({ text, mode = 'summary', lang = 'en', userSettings = {}, env = process.env, calls = {} } = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    return { ok: false, reason: 'empty' };
  }

  const safeMode = normalizeMode(mode);
  const provider = selectNoteAiProvider({ userSettings, env, calls });
  if (!provider) {
    return { ok: false, reason: 'no_api_key' };
  }

  const prompt = buildNotePrompt(cleanText, safeMode, lang);
  try {
    const raw = await provider.call(provider.key, prompt, null, [], null);
    const parsed = parseNoteAiOutput(raw, safeMode);
    if (!parsed.formattedText) {
      return { ok: false, reason: 'empty_response', provider: provider.label };
    }
    return {
      ok: true,
      mode: safeMode,
      provider: provider.label,
      headline: parsed.headline,
      bullets: parsed.bullets,
      formattedText: parsed.formattedText,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      provider: provider.label,
      error: String(err?.message || 'Request failed').slice(0, 160),
    };
  }
}

module.exports = {
  normalizeMode,
  selectNoteAiProvider,
  buildNotePrompt,
  parseNoteAiOutput,
  transformNoteWithAi,
};
