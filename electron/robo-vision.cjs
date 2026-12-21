const {
  isGeminiAuthError,
  isGeminiModelUnavailableError,
} = require('./gemini-models.cjs');

function parseImageDataUrl(raw) {
  const dataUrl = String(raw || '').trim();
  if (!dataUrl) return null;
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg';
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1].trim() : dataUrl;
  if (!base64) return null;
  return { mimeType, base64 };
}

function buildVisionPrompt({ question, history, isTr }) {
  const cleanQ = String(question || '').trim();
  const baseInstruction = cleanQ
    ? (isTr
        ? `Kullanıcının eklediği ekran görüntüsünü dikkatle incele ve sorusuna/isteğine doğrudan, net ve doğru şekilde Türkçe yanıt ver:\n"${cleanQ}"`
        : `Carefully inspect the attached screenshot and respond directly, clearly, and accurately in English to the user's request:\n"${cleanQ}"`)
    : (isTr
        ? 'Bu ekran görüntüsündeki içeriği incele. Hata mesajı, kod, arayüz, tablo veya metin varsa ne olduğunu ve gerekiyorsa çözümünü kısa, net ve anlaşılır şekilde Türkçe açıkla; yabancı dilde metinse çevirisini de ekle.'
        : 'Analyze this screenshot. If it shows an error, code, UI, chart, or text, explain clearly and concisely in English what it means and any actionable solution; if foreign text, include a translation.');

  if (!Array.isArray(history) || history.length === 0) {
    return baseInstruction;
  }

  const formattedTurns = history
    .slice(-4)
    .filter((turn) => turn && (turn.user || turn.assistant))
    .map((turn) => `User: ${String(turn.user || '').trim()}\nAssistant: ${String(turn.assistant || '').trim()}`)
    .join('\n\n');

  if (!formattedTurns) return baseInstruction;
  return isTr
    ? `Aynı ekran görüntüsüyle ilgili önceki konuşma:\n${formattedTurns}\n\nYeni kullanıcı mesajı:\n${baseInstruction}`
    : `Previous conversation about this same screenshot:\n${formattedTurns}\n\nNew user message:\n${baseInstruction}`;
}

async function callGeminiVision({
  apiKey,
  mimeType,
  base64,
  prompt,
  fetchFn,
  resolveModelsFn,
  modelCooldownMap,
  lastWorkingModelObj,
}) {
  const models = typeof resolveModelsFn === 'function'
    ? await resolveModelsFn(apiKey)
    : ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash'];
  const now = Date.now();
  let activeModels = models.filter((m) => ((modelCooldownMap?.get(`${m}:vision`)) || 0) <= now);
  if (activeModels.length === 0 && models.length > 0) {
    activeModels = [models[0]];
  }

  const retryableStatuses = new Set([400, 404, 429, 500, 502, 503, 504]);
  let lastErr = 'Analiz yapılamadı.';

  for (let i = 0; i < activeModels.length; i += 1) {
    const modelId = activeModels[i];
    const coolKey = `${modelId}:vision`;
    const body = JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 2048,
      },
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22000);
    try {
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body,
          signal: controller.signal,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        lastErr = errMsg;
        if (isGeminiAuthError(res.status, errMsg)) {
          return { ok: false, error: lastErr, authError: true };
        }
        const isUnavailable = res.status === 404 || isGeminiModelUnavailableError(res.status, errMsg);
        if (res.status === 429 || res.status === 503 || isUnavailable) {
          modelCooldownMap?.set(coolKey, Date.now() + 90000);
          if (isUnavailable && lastWorkingModelObj && lastWorkingModelObj.gemini === modelId) {
            lastWorkingModelObj.gemini = '';
          }
        }
        if ((retryableStatuses.has(res.status) || isUnavailable) && i < activeModels.length - 1) {
          continue;
        }
        return { ok: false, error: lastErr };
      }

      const rawParts = data?.candidates?.[0]?.content?.parts || [];
      const nonThoughtText = rawParts
        .filter((p) => p && !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('')
        .trim();
      const fallbackText = rawParts
        .map((p) => p?.text || '')
        .join('')
        .trim();
      const text = nonThoughtText || fallbackText;
      if (text) {
        return { ok: true, text, provider: 'Gemini Vision' };
      }
      lastErr = 'Yanıt boş döndü.';
    } catch (err) {
      lastErr = err?.message || 'Bağlantı hatası.';
      if (isGeminiAuthError(err)) {
        return { ok: false, error: lastErr, authError: true };
      }
      if (i === activeModels.length - 1) {
        return { ok: false, error: lastErr };
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: false, error: lastErr };
}

async function callOpenAiVision({ apiKey, mimeType, base64, prompt, fetchFn }) {
  const models = ['gpt-4o', 'gpt-4.1-mini', 'gpt-4o-mini'];
  let lastErr = 'OpenAI Vision analizi yapılamadı.';
  for (const model of models) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 24000);
    try {
      const res = await fetchFn('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          max_tokens: 1500,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${mimeType};base64,${base64}`, detail: 'high' },
                },
              ],
            },
          ],
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastErr = data?.error?.message || `HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) {
          return { ok: false, error: lastErr, authError: true };
        }
        continue;
      }
      const text = String(data?.choices?.[0]?.message?.content || '').trim();
      if (text) return { ok: true, text, provider: 'OpenAI Vision' };
    } catch (err) {
      lastErr = err?.message || lastErr;
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: false, error: lastErr };
}

async function callAnthropicVision({ apiKey, mimeType, base64, prompt, fetchFn }) {
  const models = ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-sonnet-latest'];
  let lastErr = 'Claude Vision analizi yapılamadı.';
  for (const model of models) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 24000);
    try {
      const res = await fetchFn('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1500,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: { type: 'base64', media_type: mimeType, data: base64 },
                },
                { type: 'text', text: prompt },
              ],
            },
          ],
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastErr = data?.error?.message || `HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) {
          return { ok: false, error: lastErr, authError: true };
        }
        continue;
      }
      const text = (data?.content || [])
        .filter((b) => b && b.type === 'text')
        .map((b) => b.text || '')
        .join('\n')
        .trim();
      if (text) return { ok: true, text, provider: 'Claude Vision' };
    } catch (err) {
      lastErr = err?.message || lastErr;
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: false, error: lastErr };
}

async function analyzeScreenImage({
  payload = {},
  userSettings = {},
  isTr = true,
  fetchFn,
  resolveGeminiModelsFn,
  modelCooldownMap,
  lastWorkingModelObj,
} = {}) {
  const parsed = parseImageDataUrl(payload.imageDataUrl);
  if (!parsed) {
    return {
      ok: false,
      error: isTr ? 'Görüntü verisi bulunamadı.' : 'Image data not found.',
    };
  }

  const geminiKey = userSettings.geminiEnabled !== false
    ? String(userSettings.geminiApiKey || process.env.BEDO_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim()
    : '';
  const openaiKey = userSettings.codexEnabled !== false && userSettings.openaiEnabled !== false
    ? String(userSettings.openaiApiKey || userSettings.codexApiKey || process.env.BEDO_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '').trim()
    : '';
  const anthropicKey = userSettings.claudeEnabled !== false && userSettings.anthropicEnabled !== false
    ? String(userSettings.anthropicApiKey || userSettings.claudeApiKey || process.env.BEDO_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || '').trim()
    : '';

  if (!geminiKey && !openaiKey && !anthropicKey) {
    return {
      ok: false,
      error: isTr
        ? 'Ekran analizi için Ayarlar → Bağlantılar bölümünden Gemini, OpenAI veya Claude API anahtarı ekleyin.'
        : 'Add a Gemini, OpenAI, or Claude API key in Settings → Connections to analyze screenshots.',
    };
  }

  const prompt = buildVisionPrompt({
    question: payload.question,
    history: payload.history,
    isTr,
  });

  const preferred = String(payload.provider || '').trim().toLowerCase();
  const candidates = [];
  const pushIf = (id, key) => {
    if (key && !candidates.some((c) => c.id === id)) {
      candidates.push({ id, key });
    }
  };
  if (preferred === 'openai' || preferred === 'codex' || preferred === 'gpt') pushIf('openai', openaiKey);
  if (preferred === 'claude' || preferred === 'anthropic') pushIf('anthropic', anthropicKey);
  if (preferred === 'gemini') pushIf('gemini', geminiKey);
  pushIf('gemini', geminiKey);
  pushIf('openai', openaiKey);
  pushIf('anthropic', anthropicKey);

  let lastResult = { ok: false, error: isTr ? 'Analiz yapılamadı.' : 'Analysis failed.' };
  for (const cand of candidates) {
    if (cand.id === 'gemini') {
      lastResult = await callGeminiVision({
        apiKey: cand.key,
        mimeType: parsed.mimeType,
        base64: parsed.base64,
        prompt,
        fetchFn,
        resolveModelsFn: resolveGeminiModelsFn,
        modelCooldownMap,
        lastWorkingModelObj,
      });
    } else if (cand.id === 'openai') {
      lastResult = await callOpenAiVision({
        apiKey: cand.key,
        mimeType: parsed.mimeType,
        base64: parsed.base64,
        prompt,
        fetchFn,
      });
    } else {
      lastResult = await callAnthropicVision({
        apiKey: cand.key,
        mimeType: parsed.mimeType,
        base64: parsed.base64,
        prompt,
        fetchFn,
      });
    }
    if (lastResult.ok) return lastResult;
  }

  return lastResult;
}

module.exports = {
  analyzeScreenImage,
  parseImageDataUrl,
  buildVisionPrompt,
};
