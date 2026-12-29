'use strict';

const https = require('https');
const { normalizeLanguage } = require('./i18n.cjs');

function createLlmClient({
  getLanguage = () => 'Turkish',
  httpsStreamSseIpv4,
  httpsRequestTextIpv4,
  resolveGeminiModels,
  resolveClaudeModels,
  resolveOpenAiModels,
  GEMINI_AGENT_FUNCTION_DECLARATIONS,
  _executeAgentWebSearch,
  _executeAgentReadWebpage,
  _extractDomainLabel,
  sanitizeModelAnswer,
  _wrapDelta,
  isGeminiAuthError,
  isGeminiModelUnavailableError,
  PREFERRED_FAST_GEMINI,
  _lastWorkingModel,
  _modelCooldownUntil,
  loadUserMemoryContextForPrompt,
  getLocalRagEnvOverrides,
  executeLocalRagSearch,
  trMain,
} = {}) {
  function buildLiveSystemInstruction(mode = 'agent') {
    const isTr = normalizeLanguage(getLanguage()) === 'tr';
    const nowStr = new Date().toLocaleDateString(isTr ? 'tr-TR' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const base = trMain(getLanguage(), 'roboSystemPrompt');
    const memBlock = loadUserMemoryContextForPrompt();

    if (isTr) {
      const toolGuidance =
        mode === 'native_search'
          ? '- Güncel veya zamana duyarlı her bilgide canlı web aramasını kullan.'
          : mode === 'agent'
            ? '- Güncel olaylar, tarihler, fiyatlar, kurlar, takvimler, sürümler veya kesinliğinden emin olmadığın her olgu için eğitim belleğine güvenme; `web_search` aracını çağır. Arama özetleri (snippet) tek başına yeterli detayı içermiyorsa en alakalı URL\'leri `read_webpage` ile açıp tam metni/tabloyu oku; gerekirse farklı açılardan ek `web_search` çağrısı yap. Kullanıcının kendi bilgisayarındaki yerel belgeler, notlar, PDF/DOCX raporlar veya dosyalarla ilgili sorularda `local_rag_search` aracını çağır; yerel sonuçta `needsWebSearch: true` dönerse güncel bilgiyle tamamlamak için `web_search` ile birleştir (yerel kaynakları `[DosyaAdı](file:///...)` olarak Kaynaklar altında göster).'
            : '- Yanıtını yalnızca doğrulanmış bilgilere dayandır.';
      return (
        `[BUGÜNÜN TARİHİ: ${nowStr}]\n${memBlock}${base}\n` +
        `İLKELER:\n` +
        `${toolGuidance}\n` +
        `- Bugünün tarihini (${nowStr}) her zaman referans al; geçmiş tarihli verileri gelecekteki olaylarla veya eski sürümleri güncel sürümlerle karıştırma.\n` +
        `- Doğrulanmış kaynaklarda yer almayan hiçbir sayıyı, fiyatı, tarihi veya adı ASLA uydurma; anlık dinamik sorgu gerektiren bir veri kaynaklarda açıkça yoksa uydurmak yerine mevcut doğrulanmış kapsamı netçe belirt.\n` +
        `- "Arama yapıyorum / lütfen bekleyin" gibi ara cümleler yazma; araştırmanı araçlarla tamamlayıp doğrudan nihai yanıtı ver.\n` +
        `- Web kaynaklarından yararlandığında yanıtın sonuna "Kaynaklar:" başlığıyla kullandığın gerçek sayfaları [Site Adı](URL) biçiminde ekle.`
      );
    }

    const toolGuidanceEn =
      mode === 'native_search'
        ? '- Use live web search for any current or time-sensitive fact.'
        : mode === 'agent'
          ? '- Never rely on pretraining memory for current events, dates, prices, rates, schedules, releases, or uncertain facts: call `web_search`, and whenever snippets lack complete details, call `read_webpage` on the best URLs (or run a refined `web_search`).'
          : '- Rely strictly on verified facts.';
    return (
      `[TODAY'S DATE: ${nowStr}]\n${memBlock}${base}\n` +
      `PRINCIPLES:\n` +
      `${toolGuidanceEn}\n` +
      `- Anchor all temporal reasoning to today's date (${nowStr}); never confuse past events or legacy versions with current ones.\n` +
      `- NEVER fabricate numbers, prices, dates, or names absent from retrieved sources; if live interactive data is unavailable in static sources, state the verified scope honestly.\n` +
      `- Do not output interim filler ("searching, please wait"); complete tool calls first and stream the final answer directly, citing used pages under "Sources:" as [Site](URL).`
    );
  }

  const _searchToolBlockedUntil = { gemini: 0, claude: 0, openai: 0 };
  const SEARCH_BLOCK_MS = 30 * 60 * 1000;

  // Zero-example ReAct research controller (fast JSON mode, ~600-900ms/step, avoids Gemini Free-Tier functionDeclarations SSE stalls)
  async function _runGeminiReactStep(apiKey, controllerModels, statePrompt) {
    const now = Date.now();
    let activeModels = (controllerModels || []).filter((m) => (_modelCooldownUntil.get(`${m}:react`) || 0) <= now);
    if (activeModels.length === 0 && controllerModels?.length > 0) {
      activeModels = [controllerModels[0]];
    }
    for (const modelId of activeModels) {
      const coolKey = `${modelId}:react`;
      const t0 = Date.now();
      const r = await httpsRequestTextIpv4(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: statePrompt }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 320,
              responseMimeType: 'application/json',
            },
          }),
          timeoutMs: 4800,
        }
      );
      if (process.env.BEDO_DEBUG_LLM) {
        console.log(`[react] ${modelId} status=${r.status} ${Date.now() - t0}ms`);
      }
      if (!r.ok) {
        if (isGeminiAuthError(r.status, r.text)) {
          throw new Error(`${r.status}: ${r.text || `HTTP ${r.status}`}`);
        }
        const isUnavailable = r.status === 404 || isGeminiModelUnavailableError(r.status, r.text);
        if (isUnavailable || r.status === 429 || r.status === 503 || r.status === 0) {
          _modelCooldownUntil.set(coolKey, Date.now() + 90000);
          if (isUnavailable && _lastWorkingModel.gemini === modelId) {
            _lastWorkingModel.gemini = '';
          }
          continue;
        }
        continue;
      }
      try {
        const parsed = JSON.parse(r.text || '{}');
        const txt = (parsed?.candidates?.[0]?.content?.parts || [])
          .filter((p) => !p?.thought && p?.text)
          .map((p) => p.text)
          .join('');
        const m = /\{[\s\S]*\}/.exec(txt);
        if (m) return JSON.parse(m[0]);
      } catch {}
    }
    return null;
  }

  async function _runUniversalResearchLoop(question, historyTurns, runStepFn, onProgress) {
    const latest = String(question || '').trim();
    if (!latest) return '';

    const today = new Date().toISOString().slice(0, 10);
    const histText = (historyTurns || [])
      .slice(-4)
      .map((t) => `User: ${String(t.userText || '').slice(0, 280)}\nAssistant: ${String(t.assistantText || '').slice(0, 280)}`)
      .join('\n');

    const observations = [];
    const searchedQueries = new Set();
    const readUrls = new Set();
    const discoveredUrls = new Set();
    const discoveredDomains = new Set();

    for (let step = 0; step < 3; step += 1) {
      const obsSummary = observations
        .map((o, i) => `Observation ${i + 1} (${o.kind}):\n${o.summary}`)
        .join('\n\n');

      const reactPrompt =
        `Today's date: ${today}.\n` +
        `You are an autonomous research controller deciding the next step to answer the user accurately.\n\n` +
        `Conversation history:\n${histText || '(none)'}\n\n` +
        `Latest user message: "${latest}"\n\n` +
        `Collected observations so far:\n${obsSummary || '(none yet)'}\n\n` +
        `Choose ONE action as strict JSON:\n` +
        `- If the message needs NO live/factual verification (pure greeting, casual chat, coding, math, rewriting, translation) OR if collected observations ALREADY contain the specific facts/dates/opponents/numbers needed to answer completely:\n` +
        `  {"action": "answer"}\n` +
        `- If you need to search the web (resolve pronouns from conversation history, fix typos, include current year when time-sensitive, use 1 to 4 targeted queries, include an English query for global topics):\n` +
        `  {"action": "web_search", "queries": ["query 1", "query 2"]}\n` +
        `- If the user asks about local documents, personal notes, PDFs, reports, or files on their computer:\n` +
        `  {"action": "local_rag_search", "query": "focused query", "scope": "all"}\n` +
        `- If search snippets were retrieved but lack exact details (e.g. full table rows, exact schedule opponent/time, full article body, exact specs/pricing), pick 1 to 4 most promising URLs from the observations to read in full:\n` +
        `  {"action": "read_webpage", "urls": ["https://..."], "focus": "exact info to extract"}`;

      if (step === 0 && typeof onProgress === 'function') {
        // Only show planning indicator if message isn't a one-word greeting
        if (latest.length > 6) {
          try { onProgress({ phase: 'planning' }); } catch {}
        }
      }

      const decision = await runStepFn(reactPrompt);
      if (!decision || decision.action === 'answer') {
        if (observations.length === 0 && typeof onProgress === 'function') {
          try { onProgress({ phase: 'idle' }); } catch {}
        }
        break;
      }

      if (decision.action === 'web_search' && Array.isArray(decision.queries)) {
        const freshQueries = decision.queries
          .map((q) => String(q || '').trim())
          .filter((q) => q && !searchedQueries.has(q.toLowerCase()))
          .slice(0, 4);
        if (!freshQueries.length) break;
        freshQueries.forEach((q) => searchedQueries.add(q.toLowerCase()));
        const res = await _executeAgentWebSearch({ queries: freshQueries }, onProgress);
        for (const r of res.results || []) {
          if (r.url) {
            discoveredUrls.add(r.url);
            const d = _extractDomainLabel(r.url);
            if (d) discoveredDomains.add(d);
          }
        }
        const compact = [
          res.liveExchangeAndCrypto || '',
          res.liveWeather || '',
          ...(res.results || []).map(
            (r, idx) => `[${idx + 1}] ${r.title}${r.date ? ` (${r.date})` : ''} | URL: ${r.url}\nSnippet: ${r.snippet}`
          ),
        ]
          .filter(Boolean)
          .join('\n');
        observations.push({ kind: `web_search(${freshQueries.join('; ')})`, summary: compact || 'No results.' });
        continue;
      }

      if (decision.action === 'local_rag_search' && decision.query) {
        const localKey = `local:${String(decision.query).trim().toLowerCase()}`;
        if (searchedQueries.has(localKey)) break;
        searchedQueries.add(localKey);
        const localRes = await executeLocalRagSearch(
          { query: decision.query, scope: decision.scope || 'all' },
          {
            onProgress,
            envOverrides: getLocalRagEnvOverrides(),
          }
        );
        const localSummary = (localRes.chunks || [])
          .map(
            (c) =>
              `[${c.refId}] ${c.fileName} (Section: ${c.section}${c.pageNumber ? `, p.${c.pageNumber}` : ''}${c.modifiedAt ? `, Date: ${c.modifiedAt}` : ''}) | URI: ${c.fileUri}\n${c.text}`
          )
          .join('\n\n');
        observations.push({
          kind: `local_rag_search(${decision.query}) [grade=${localRes.status}, conf=${localRes.confidence}, needsWebSearch=${localRes.needsWebSearch}]`,
          summary: localSummary || 'No matching local documents.',
        });
        continue;
      }

      if (decision.action === 'read_webpage' && Array.isArray(decision.urls)) {
        const freshUrls = decision.urls
          .map((u) => String(u || '').trim())
          .filter((u) => /^https?:\/\//i.test(u) && !readUrls.has(u))
          .slice(0, 4);
        if (!freshUrls.length) break;
        freshUrls.forEach((u) => readUrls.add(u));
        const res = await _executeAgentReadWebpage({ urls: freshUrls, focus: decision.focus || latest }, onProgress);
        const compact = (res.pages || [])
          .map((p) => `URL: ${p.url}\nContent:\n${p.content}`)
          .join('\n\n');
        observations.push({ kind: `read_webpage(${freshUrls.length} pages)`, summary: compact || 'Empty.' });
        continue;
      }

      break;
    }

    if (!observations.length) return '';
    if (typeof onProgress === 'function') {
      try {
        onProgress({
          phase: 'writing',
          domains: [...discoveredDomains].slice(0, 5),
          totalSources: discoveredUrls.size || observations.length,
        });
      } catch {}
    }
    return `<web_context retrieved="${new Date().toISOString()}">\n${observations
      .map((o) => `--- ${o.kind} ---\n${o.summary}`)
      .join('\n\n')}\n</web_context>\n\n`;
  }

  function callGeminiApi(apiKey, prompt, onDelta = null, historyTurns = [], onProgress = null) {
    return (async () => {
      const cleanKey = String(apiKey || '').trim();
      const discoveredModels = await resolveGeminiModels(cleanKey);
      const controllerModels = [
        ...new Set([
          ...PREFERRED_FAST_GEMINI.filter((m) => discoveredModels.includes(m)),
          ...discoveredModels.slice(0, 3),
          ...PREFERRED_FAST_GEMINI,
        ]),
      ];
      const synthesisOrder = [
        ...new Set([
          ...PREFERRED_FAST_GEMINI.filter((m) => discoveredModels.includes(m)),
          ...discoveredModels,
          ...PREFERRED_FAST_GEMINI,
          'gemma-4-31b-it',
        ]),
      ];
      const models = _lastWorkingModel.gemini
        ? [...new Set([_lastWorkingModel.gemini, ...synthesisOrder])]
        : [...new Set(synthesisOrder)];

      const baseHistory = [];
      for (const turn of historyTurns) {
        baseHistory.push({ role: 'user', parts: [{ text: turn.userText }] });
        baseHistory.push({ role: 'model', parts: [{ text: turn.assistantText }] });
      }

      const retryableStatuses = new Set([400, 404, 429, 500, 502, 503, 504]);
      let lastError = null;
      const emit = _wrapDelta(onDelta);

      // 1) Paid / Tier-1 Native Google Search Grounding (skipped for 30m once Free Tier returns 429/400)
      if (Date.now() >= _searchToolBlockedUntil.gemini) {
        const nonGemmaModels = models.filter((m) => !m.startsWith('gemma-'));
        const nowSearch = Date.now();
        let searchCandidates = nonGemmaModels.filter((m) => (_modelCooldownUntil.get(`${m}:native_search`) || 0) <= nowSearch);
        if (searchCandidates.length === 0 && nonGemmaModels.length > 0) {
          searchCandidates = [nonGemmaModels[0]];
        }
        for (const modelId of searchCandidates) {
          const coolKey = `${modelId}:native_search`;
          let acc = '';
          const _t0 = Date.now();
          try {
            const res = await httpsStreamSseIpv4(
              `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse`,
              { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
              JSON.stringify({
                system_instruction: { parts: [{ text: buildLiveSystemInstruction('native_search') }] },
                contents: [...baseHistory, { role: 'user', parts: [{ text: prompt }] }],
                tools: [{ google_search: {} }],
                generationConfig: { maxOutputTokens: 4096, temperature: 0.2 },
              }),
              (chunk) => {
                for (const part of chunk?.candidates?.[0]?.content?.parts || []) {
                  if (!part?.thought && part?.text) {
                    acc += part.text;
                    if (emit) emit(acc);
                  }
                }
              },
              9000
            );
            if (process.env.BEDO_DEBUG_LLM) console.log(`[llm] ${modelId} mode=native_search status=${res.status} ${Date.now() - _t0}ms`);
            if (res.ok && sanitizeModelAnswer(acc).trim()) {
              _lastWorkingModel.gemini = modelId;
              return sanitizeModelAnswer(acc).trim();
            }
            const errMsg = res.errJson?.error?.message || res.errRaw || '';
            if (isGeminiAuthError(res.status, errMsg)) {
              throw new Error(`${res.status}: ${errMsg || `HTTP ${res.status}`}`);
            }
            if (res.status === 429 || res.status === 400) {
              _searchToolBlockedUntil.gemini = Date.now() + SEARCH_BLOCK_MS;
              break;
            }
            if (res.status === 404 || isGeminiModelUnavailableError(res.status, errMsg)) {
              _modelCooldownUntil.set(coolKey, Date.now() + 90000);
              if (_lastWorkingModel.gemini === modelId) _lastWorkingModel.gemini = '';
              continue;
            }
            break;
          } catch (err) {
            if (isGeminiAuthError(err) || /^(401|403):/.test(err?.message || '')) throw err;
            break;
          }
        }
      }

      // 2) Autonomous multi-step ReAct research loop (LLM decides whether to answer directly, search, or read pages)
      const webContext = await _runUniversalResearchLoop(
        prompt,
        historyTurns,
        (statePrompt) => _runGeminiReactStep(cleanKey, controllerModels, statePrompt),
        onProgress
      );

      // 3) Stream grounded final synthesis over SSE (zero functionDeclarations payload -> fast 1.5-3s streaming)
      const sysText = buildLiveSystemInstruction('plain');
      const finalUserText = `${webContext}${prompt}`;

      const nowSynth = Date.now();
      let synthCandidates = models.filter((m) => (_modelCooldownUntil.get(`${m}:synth`) || 0) <= nowSynth);
      if (synthCandidates.length === 0 && models.length > 0) {
        synthCandidates = [models[0]];
      }
      for (const modelId of synthCandidates) {
        const isGemma = modelId.startsWith('gemma-');
        const coolKey = `${modelId}:synth`;
        const _t0 = Date.now();
        try {
          let acc = '';
          let blockReason = '';
          const contents = isGemma
            ? [{ role: 'user', parts: [{ text: `${sysText}\n\n${finalUserText}` }] }]
            : [...baseHistory, { role: 'user', parts: [{ text: finalUserText }] }];

          const res = await httpsStreamSseIpv4(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse`,
            { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
            JSON.stringify({
              ...(isGemma ? {} : { system_instruction: { parts: [{ text: sysText }] } }),
              contents,
              generationConfig: { maxOutputTokens: 4096, temperature: 0.2 },
            }),
            (chunk) => {
              if (chunk?.promptFeedback?.blockReason) blockReason = chunk.promptFeedback.blockReason;
              for (const part of chunk?.candidates?.[0]?.content?.parts || []) {
                if (!part?.thought && part?.text) {
                  acc += part.text;
                  if (emit) emit(acc);
                }
              }
            },
            10000
          );
          if (process.env.BEDO_DEBUG_LLM) console.log(`[llm] ${modelId} mode=synth status=${res.status} ${Date.now() - _t0}ms`);
          if (!res.ok) {
            const msg = res.errJson?.error?.message || res.errRaw || `HTTP ${res.status}`;
            lastError = new Error(`${res.status}: ${msg}`);
            if (isGeminiAuthError(res.status, msg)) throw lastError;
            const isUnavailable = res.status === 404 || isGeminiModelUnavailableError(res.status, msg);
            if (res.status === 429 || res.status === 503 || isUnavailable) {
              _modelCooldownUntil.set(coolKey, Date.now() + 90000);
            }
            if (_lastWorkingModel.gemini === modelId && (res.status === 429 || res.status === 503 || isUnavailable)) {
              _lastWorkingModel.gemini = '';
            }
            if (retryableStatuses.has(res.status) || isUnavailable) continue;
            throw lastError;
          }
          const cleanAnswer = sanitizeModelAnswer(acc).trim();
          if (!cleanAnswer && blockReason) {
            throw new Error(`İstek güvenlik filtresine takıldı (${blockReason}).`);
          }
          if (cleanAnswer) {
            if (!isGemma) _lastWorkingModel.gemini = modelId;
            return cleanAnswer;
          }
        } catch (error) {
          if (error?.message === 'TIMEOUT') {
            lastError = new Error('TIMEOUT');
            _modelCooldownUntil.set(coolKey, Date.now() + 90000);
            if (_lastWorkingModel.gemini === modelId) _lastWorkingModel.gemini = '';
            continue;
          }
          if (isGeminiAuthError(error) || /^(401|403):/.test(error?.message || '') || /güvenlik filtresine/i.test(error?.message || '')) {
            throw error;
          }
          lastError = error;
        }
      }
      if (lastError) throw lastError;
      return '';
    })();
  }

  // Anthropic Claude API streaming query (+ native web_search & universal agentic tool fallback)
  async function callClaudeApi(apiKey, prompt, onDelta = null, historyTurns = [], onProgress = null) {
    const cleanKey = String(apiKey || '').trim();
    const models = await resolveClaudeModels(cleanKey);
    const baseMessages = [];
    for (const turn of historyTurns) {
      baseMessages.push({ role: 'user', content: turn.userText });
      baseMessages.push({ role: 'assistant', content: turn.assistantText });
    }
    baseMessages.push({ role: 'user', content: prompt });

    const claudeAgentTools = GEMINI_AGENT_FUNCTION_DECLARATIONS.map((fn) => ({
      name: fn.name,
      description: fn.description,
      input_schema: {
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(fn.parameters.properties).map(([k, v]) => [
            k,
            v.type === 'ARRAY'
              ? { type: 'array', items: { type: 'string' }, description: v.description }
              : { type: 'string', description: v.description },
          ])
        ),
        required: fn.parameters.required,
      },
    }));

    let lastErr = null;
    const modes = Date.now() < _searchToolBlockedUntil.claude ? ['agent'] : ['native_search', 'agent'];

    for (const mode of modes) {
      let abortMode = false;
      for (let i = 0; i < models.length && !abortMode; i += 1) {
        try {
          const messages = baseMessages.map((m) => ({ ...m }));
          const maxRounds = mode === 'agent' ? 4 : 1;

          for (let round = 0; round < maxRounds; round += 1) {
            let roundText = '';
            const toolUses = [];
            let curTool = null;

            const res = await httpsStreamSseIpv4(
              'https://api.anthropic.com/v1/messages',
              {
                'x-api-key': cleanKey,
                'anthropic-version': '2023-06-01',
                'Content-Type': 'application/json',
              },
              JSON.stringify({
                model: models[i],
                max_tokens: 3072,
                system: buildLiveSystemInstruction(mode),
                stream: true,
                ...(mode === 'native_search'
                  ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] }
                  : round < maxRounds - 1
                    ? { tools: claudeAgentTools }
                    : {}),
                messages,
              }),
              (ev) => {
                if (ev?.type === 'content_block_start' && ev?.content_block?.type === 'tool_use') {
                  curTool = { id: ev.content_block.id, name: ev.content_block.name, json: '' };
                } else if (ev?.type === 'content_block_delta') {
                  if (ev.delta?.type === 'text_delta' && ev.delta.text) {
                    roundText += ev.delta.text;
                    if (!curTool && toolUses.length === 0 && typeof onDelta === 'function') {
                      onDelta(sanitizeModelAnswer(roundText));
                    }
                  } else if (ev.delta?.type === 'input_json_delta' && curTool) {
                    curTool.json += ev.delta.partial_json || '';
                  }
                } else if (ev?.type === 'content_block_stop' && curTool) {
                  let input = {};
                  try { input = JSON.parse(curTool.json || '{}'); } catch {}
                  toolUses.push({ id: curTool.id, name: curTool.name, input });
                  curTool = null;
                }
              },
              18000
            );

            if (!res.ok) {
              const msg = res.errJson?.error?.message || `HTTP ${res.status}`;
              lastErr = new Error(`${res.status}: ${msg}`);
              if (mode === 'native_search' && (res.status === 400 || res.status === 429)) {
                _searchToolBlockedUntil.claude = Date.now() + SEARCH_BLOCK_MS;
                abortMode = true;
                break;
              }
              if (res.status === 401 || res.status === 403) throw lastErr;
              break;
            }

            if (mode === 'agent' && toolUses.length > 0 && round < maxRounds - 1) {
              if (typeof onDelta === 'function') onDelta('');
              const assistantContent = [];
              if (roundText) assistantContent.push({ type: 'text', text: roundText });
              for (const tu of toolUses) assistantContent.push({ type: 'tool_use', id: tu.id, name: tu.name, input: tu.input });
              messages.push({ role: 'assistant', content: assistantContent });

              const toolResults = await Promise.all(
                toolUses.map(async (tu) => {
                  const out =
                    tu.name === 'web_search'
                      ? await _executeAgentWebSearch(tu.input, onProgress)
                      : tu.name === 'local_rag_search'
                        ? await executeLocalRagSearch(tu.input, { onProgress, envOverrides: getLocalRagEnvOverrides() })
                        : await _executeAgentReadWebpage(tu.input, onProgress);
                  return { type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(out) };
                })
              );
              messages.push({ role: 'user', content: toolResults });
              if (typeof onProgress === 'function') {
                try { onProgress({ phase: 'writing' }); } catch {}
              }
              continue;
            }

            const clean = sanitizeModelAnswer(roundText).trim();
            if (clean) return clean;
            break;
          }
        } catch (err) {
          if (/^(401|403):/.test(err?.message || '')) throw err;
          lastErr = err;
        }
      }
    }
    if (lastErr) throw lastErr;
    return '';
  }

  // OpenAI API streaming query (+ Responses web_search_preview & universal Chat Completions tool loop)
  async function callOpenAiApi(apiKey, prompt, onDelta = null, historyTurns = [], onProgress = null) {
    const cleanKey = String(apiKey || '').trim();
    const models = await resolveOpenAiModels(cleanKey);

    const inputItems = [];
    const baseChatMessages = [{ role: 'system', content: buildLiveSystemInstruction('agent') }];
    for (const turn of historyTurns) {
      inputItems.push({ role: 'user', content: turn.userText });
      inputItems.push({ role: 'assistant', content: turn.assistantText });
      baseChatMessages.push({ role: 'user', content: turn.userText });
      baseChatMessages.push({ role: 'assistant', content: turn.assistantText });
    }
    inputItems.push({ role: 'user', content: prompt });
    baseChatMessages.push({ role: 'user', content: prompt });

    const openAiTools = GEMINI_AGENT_FUNCTION_DECLARATIONS.map((fn) => ({
      type: 'function',
      function: {
        name: fn.name,
        description: fn.description,
        parameters: {
          type: 'object',
          properties: Object.fromEntries(
            Object.entries(fn.parameters.properties).map(([k, v]) => [
              k,
              v.type === 'ARRAY'
                ? { type: 'array', items: { type: 'string' }, description: v.description }
                : { type: 'string', description: v.description },
            ])
          ),
          required: fn.parameters.required,
        },
      },
    }));

    let lastErr = null;
    for (let i = 0; i < models.length; i += 1) {
      if (Date.now() >= _searchToolBlockedUntil.openai) {
        try {
          let accumulated = '';
          const res = await httpsStreamSseIpv4(
            'https://api.openai.com/v1/responses',
            { Authorization: `Bearer ${cleanKey}`, 'Content-Type': 'application/json' },
            JSON.stringify({
              model: models[i],
              instructions: buildLiveSystemInstruction('native_search'),
              input: inputItems,
              tools: [{ type: 'web_search_preview' }],
              stream: true,
            }),
            (ev) => {
              if (ev?.type === 'response.output_text.delta' && ev.delta) {
                accumulated += ev.delta;
                if (typeof onDelta === 'function') onDelta(sanitizeModelAnswer(accumulated));
              }
            },
            15000
          );
          if (res.ok && accumulated.trim()) return sanitizeModelAnswer(accumulated).trim();
          if (res.status === 400 || res.status === 429) {
            _searchToolBlockedUntil.openai = Date.now() + SEARCH_BLOCK_MS;
          }
        } catch {}
      }

      try {
        const chatMessages = baseChatMessages.map((m) => ({ ...m }));
        for (let round = 0; round < 4; round += 1) {
          let roundText = '';
          const toolCallMap = new Map();
          const res = await httpsStreamSseIpv4(
            'https://api.openai.com/v1/chat/completions',
            { Authorization: `Bearer ${cleanKey}`, 'Content-Type': 'application/json' },
            JSON.stringify({
              model: models[i],
              max_tokens: 3072,
              stream: true,
              ...(round < 3 ? { tools: openAiTools } : {}),
              messages: chatMessages,
            }),
            (ev) => {
              const delta = ev?.choices?.[0]?.delta;
              if (delta?.tool_calls) {
                for (const tc of delta.tool_calls) {
                  const slot = toolCallMap.get(tc.index) || { id: '', name: '', arguments: '' };
                  if (tc.id) slot.id = tc.id;
                  if (tc.function?.name) slot.name += tc.function.name;
                  if (tc.function?.arguments) slot.arguments += tc.function.arguments;
                  toolCallMap.set(tc.index, slot);
                }
              } else if (delta?.content) {
                roundText += delta.content;
                if (toolCallMap.size === 0 && typeof onDelta === 'function') {
                  onDelta(sanitizeModelAnswer(roundText));
                }
              }
            },
            16000
          );
          if (!res.ok) {
            const msg = res.errJson?.error?.message || `HTTP ${res.status}`;
            lastErr = new Error(`${res.status}: ${msg}`);
            if (res.status === 401 || res.status === 403) throw lastErr;
            break;
          }
          const toolCalls = [...toolCallMap.values()].filter((t) => t.name);
          if (toolCalls.length > 0 && round < 3) {
            if (typeof onDelta === 'function') onDelta('');
            chatMessages.push({
              role: 'assistant',
              content: roundText || null,
              tool_calls: toolCalls.map((tc) => ({
                id: tc.id,
                type: 'function',
                function: { name: tc.name, arguments: tc.arguments || '{}' },
              })),
            });
            for (const tc of toolCalls) {
              let parsedArgs = {};
              try { parsedArgs = JSON.parse(tc.arguments || '{}'); } catch {}
              const out =
                tc.name === 'web_search'
                  ? await _executeAgentWebSearch(parsedArgs, onProgress)
                  : tc.name === 'local_rag_search'
                    ? await executeLocalRagSearch(parsedArgs, { onProgress, envOverrides: getLocalRagEnvOverrides() })
                    : await _executeAgentReadWebpage(parsedArgs, onProgress);
              chatMessages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) });
            }
            if (typeof onProgress === 'function') {
              try { onProgress({ phase: 'writing' }); } catch {}
            }
            continue;
          }
          if (roundText.trim()) return sanitizeModelAnswer(roundText).trim();
          break;
        }
      } catch (err) {
        if (/^(401|403):/.test(err?.message || '')) throw err;
        lastErr = err;
      }
    }
    if (lastErr) throw lastErr;
    return '';
  }

  function getLocalSmartReply(q, mode) {
    const lower = q.toLowerCase().trim();

    // 1. Math expressions (e.g. 15 * 8, 120 / 4)
    if (/^[\d\s\+\-\*\/\(\)\.\^\%]+$/.test(q) && /[\+\-\*\/]/.test(q)) {
      try {
        const sanitized = q.replace(/[^0-9\+\-\*\/\(\)\.\%]/g, '');
        const result = Function(`"use strict"; return (${sanitized})`)();
        if (typeof result === 'number' && !isNaN(result)) {
          return `${q.trim()} = ${result}`;
        }
      } catch {}
    }

    // 2. Greetings & small talk
    if (lower === 'naber' || lower === 'ne haber' || lower.includes('naber')) {
      return 'İyidir, senden naber? Çalışmalar nasıl gidiyor? Sana bugün kodlama, çeviri veya sorularında yardımcı olabilirim!';
    }
    if (lower === 'nasılsın' || lower === 'nasilsin' || lower.includes('nasıl gidiyor')) {
      return 'Harikayım, teşekkürler! Her şey yolunda. Senin günün nasıl geçiyor?';
    }
    if (
      lower === 'merhaba' ||
      lower === 'selam' ||
      lower === 'slm' ||
      lower === 'hello' ||
      lower === 'hi'
    ) {
      return 'Merhaba! Bedo hazır. Aklındaki soruyu veya üzerinde çalıştığın konuyu yazabilirsin.';
    }
    if (lower.includes('günaydın') || lower.includes('gunaydin')) {
      return 'Günaydın! Harika ve çok verimli bir gün dilerim ☀️';
    }
    if (lower.includes('iyi akşamlar') || lower.includes('iyi aksamlar')) {
      return 'İyi akşamlar! Günün nasıl geçti? Dinlenirken veya çalışırken buradayım.';
    }
    if (
      lower.includes('kimsin') ||
      lower.includes('sen kimsin') ||
      lower.includes('adın ne') ||
      lower.includes('robo nedir')
    ) {
      return 'Ben Bedo! Masaüstünde çalışan akıllı yapay zeka asistanınım. Sorularını yanıtlayabilir, kodlama ve yazım hatalarında sana destek olabilirim.';
    }
    if (
      lower.includes('teşekkür') ||
      lower.includes('tesekkur') ||
      lower === 'sağol' ||
      lower === 'eyvallah'
    ) {
      return 'Rica ederim, her zaman buradayım! Kolay gelsin.';
    }

    // 3. Mode: Check my spelling
    if (
      mode === 'Check my spelling' ||
      lower.startsWith('yazımı düzelt') ||
      lower.startsWith('düzelt')
    ) {
      const commonTypos = {
        gelcem: 'geleceğim',
        yapcam: 'yapacağım',
        gidicez: 'gideceğiz',
        gelicez: 'geleceğiz',
        bugeun: 'bugün',
        herşey: 'her şey',
        herkez: 'herkes',
        yanlız: 'yalnız',
        yalnış: 'yanlış',
        tabiki: 'tabii ki',
        farketmez: 'fark etmez',
        saol: 'sağ ol',
        bişey: 'bir şey',
      };
      let corrected = q;
      for (const [wrong, right] of Object.entries(commonTypos)) {
        const reg = new RegExp(`\\b${wrong}\\b`, 'gi');
        corrected = corrected.replace(reg, right);
      }
      if (corrected !== q) {
        return `Düzeltilmiş metin: "${corrected}"`;
      }
      return `Yazım kontrol edildi, metniniz düzgün görünüyor: "${q}"`;
    }

    // 4. Programming knowledge lookup
    if (lower.includes('usestate')) {
      return 'useState, React bileşenlerinde yerel durum (state) tutmayı sağlayan temel bir Hook\'tur. [değer, setDeğer] şeklinde iki elemanlı dizi döner.';
    }
    if (lower.includes('useeffect')) {
      return 'useEffect, React bileşenlerinde yan etkileri (veri çekme, DOM güncelleme, abonelikler) yönetir. Bağımlılık dizisi ile ne zaman çalışacağı kontrol edilir.';
    }
    if (lower.includes('react')) {
      return 'React, Meta tarafından geliştirilen, kullanıcı arayüzleri oluşturmak için kullanılan popüler bir JavaScript kütüphanesidir. Bileşen (component) tabanlı mimariye sahiptir.';
    }
    if (lower.includes('python')) {
      return 'Python, okunabilirliği yüksek, geniş kütüphane ekosistemine sahip çok amaçlı ve popüler bir programlama dilidir. Veri bilimi, yapay zeka ve web geliştirmede yaygın kullanılır.';
    }
    if (lower.includes('docker')) {
      return 'Docker, uygulamaları ve bağımlılıklarını izole konteynerlar (container) içinde paketleyerek her ortamda tutarlı çalışmasını sağlayan bir platformdur.';
    }

    return null;
  }

  return {
    callGeminiApi,
    callClaudeApi,
    callOpenAiApi,
    getLocalSmartReply,
  };
}

module.exports = {
  createLlmClient,
};
