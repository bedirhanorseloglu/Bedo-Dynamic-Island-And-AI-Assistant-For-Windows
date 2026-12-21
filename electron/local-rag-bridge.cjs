/**
 * Modular Electron Main-Process Bridge for Bedo's Hybrid Local RAG Engine.
 *
 * Delegates local document retrieval (Dense Qdrant + Sparse BM25 + Cross-Encoder Reranking
 * + Retrieval Grading) to `electron/bedo-runtime/rag/pipeline.py` with dependency-injectable
 * boundaries for fast Node unit testing.
 */
const { execFile } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');
const { resolveBedoPaths } = require('./bedo-service.cjs');

function formatLocalRagToolPayload(rawPayload) {
  if (!rawPayload || rawPayload.ok === false) {
    return {
      ok: false,
      status: 'insufficient',
      confidence: 0,
      needsWebSearch: true,
      error: rawPayload?.error || 'Yerel RAG motoruna ulaşılamadı.',
      chunks: [],
    };
  }

  const grade = rawPayload.grade || {};
  const sources = Array.isArray(rawPayload.local_sources) ? rawPayload.local_sources : [];
  const chunks = sources.map((item, idx) => {
    const chunk = item?.chunk || {};
    const meta = chunk?.metadata || {};
    let fileUri = '';
    try {
      if (meta.source_path) {
        fileUri = pathToFileURL(String(meta.source_path)).toString();
      }
    } catch {}
    return {
      refId: `L${idx + 1}`,
      fileName: meta.file_name || 'belge',
      sourcePath: meta.source_path || '',
      fileUri,
      section: meta.section_title || 'Genel',
      pageNumber: meta.page_number ?? null,
      modifiedAt: meta.modified_at || '',
      score: Number(item?.final_score || 0),
      text: String(chunk.text || '').slice(0, 1400),
    };
  });

  return {
    ok: true,
    status: grade.status || (chunks.length ? 'partial' : 'insufficient'),
    confidence: Number(grade.confidence || 0),
    needsWebSearch: Boolean(grade.needs_web_search),
    reason: grade.reason || '',
    optimizedWebQueries: Array.isArray(grade.optimized_queries) ? grade.optimized_queries : [],
    memoryNotes: Array.isArray(rawPayload.memory_notes) ? rawPayload.memory_notes : [],
    chunks,
  };
}

function executeLocalRagSearch(
  args = {},
  {
    execFileFn = execFile,
    resolvePathsFn = resolveBedoPaths,
    onProgress = null,
    envOverrides = {},
    timeoutMs = 14000,
  } = {}
) {
  const query = String(args?.query || '').trim();
  const scope = String(args?.scope || 'all').trim() || 'all';
  const topN = Math.max(1, Math.min(8, Number(args?.top_n || args?.topN || 5) || 5));

  if (!query) {
    return Promise.resolve(formatLocalRagToolPayload({ ok: false, error: 'Boş sorgu.' }));
  }

  const paths = resolvePathsFn();
  if (!paths?.available || !paths.pythonExe || !paths.projectDir) {
    return Promise.resolve(
      formatLocalRagToolPayload({ ok: false, error: 'Python çalışma zamanı bulunamadı.' })
    );
  }

  if (typeof onProgress === 'function') {
    try {
      onProgress({ phase: 'searching', queries: [`Yerel Belgeler: ${query}`] });
    } catch {}
  }

  const cliArgs = [
    '-m',
    'rag.pipeline',
    '--action',
    'retrieve',
    '--query',
    query,
    '--scope',
    scope,
    '--top-n',
    String(topN),
  ];

  const childEnv = {
    ...process.env,
    PYTHONIOENCODING: 'utf-8',
    PYTHONUNBUFFERED: '1',
    HF_HUB_DISABLE_XET: '1',
    HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
    ...envOverrides,
  };

  return new Promise((resolve) => {
    execFileFn(
      paths.pythonExe,
      cliArgs,
      {
        cwd: paths.projectDir,
        env: childEnv,
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024 * 4,
      },
      (err, stdout) => {
        if (err && !stdout) {
          resolve(formatLocalRagToolPayload({ ok: false, error: err.message }));
          return;
        }
        const lines = String(stdout || '')
          .trim()
          .split(/\r?\n/)
          .filter(Boolean);
        const lastJsonLine = [...lines].reverse().find((ln) => ln.trim().startsWith('{'));
        if (!lastJsonLine) {
          resolve(
            formatLocalRagToolPayload({
              ok: false,
              error: err?.message || 'Geçersiz RAG çıktısı.',
            })
          );
          return;
        }
        try {
          const parsed = JSON.parse(lastJsonLine);
          resolve(formatLocalRagToolPayload(parsed));
        } catch (parseErr) {
          resolve(formatLocalRagToolPayload({ ok: false, error: parseErr.message }));
        }
      }
    );
  });
}

module.exports = {
  executeLocalRagSearch,
  formatLocalRagToolPayload,
};
