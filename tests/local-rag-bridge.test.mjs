import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  executeLocalRagSearch,
  formatLocalRagToolPayload,
} = require('../electron/local-rag-bridge.cjs');

test('formatLocalRagToolPayload normalizes error and chunk structures cleanly', () => {
  const errOut = formatLocalRagToolPayload({ ok: false, error: 'timeout' });
  assert.equal(errOut.ok, false);
  assert.equal(errOut.needsWebSearch, true);
  assert.deepEqual(errOut.chunks, []);

  const okOut = formatLocalRagToolPayload({
    ok: true,
    grade: {
      status: 'sufficient',
      confidence: 0.91,
      needs_web_search: false,
      reason: 'Tam eşleşme.',
      optimized_queries: [],
    },
    local_sources: [
      {
        final_score: 0.89,
        chunk: {
          text: 'Qdrant hibrit arama katmanı aktif.',
          metadata: {
            file_name: 'mimari.md',
            source_path: path.resolve('mimari.md'),
            section_title: 'Depolama',
            page_number: null,
            modified_at: '2026-12-14',
          },
        },
      },
    ],
  });

  assert.equal(okOut.ok, true);
  assert.equal(okOut.status, 'sufficient');
  assert.equal(okOut.needsWebSearch, false);
  assert.equal(okOut.chunks.length, 1);
  assert.equal(okOut.chunks[0].refId, 'L1');
  assert.equal(okOut.chunks[0].fileName, 'mimari.md');
  assert.match(okOut.chunks[0].fileUri, /^file:\/\//);
});

test('executeLocalRagSearch performs end-to-end Python hybrid RAG retrieval over temporary corpus', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-rag-bridge-'));
  const docsDir = path.join(tmpDir, 'docs');
  const idxDir = path.join(tmpDir, 'index');
  fs.mkdirSync(docsDir, { recursive: true });

  fs.writeFileSync(
    path.join(docsDir, 'dagitim_rehberi.md'),
    '# Dağıtım Rehberi\n\n## Canary Yayını\n\nÜretim dağıtımlarında trafik önce %15 oranında Canary kümesine yönlendirilir ve hata oranı %0.2 altında kalırsa tam sürüme geçilir.\n',
    'utf8'
  );

  try {
    const res = await executeLocalRagSearch(
      {
        query: 'Canary yayını trafik oranı yüzde kaçtır?',
        scope: docsDir,
        top_n: 3,
      },
      {
        envOverrides: {
          BEDO_RAG_INDEX_DIR: idxDir,
          BEDO_RAG_LLM_GRADER: '0',
        },
        timeoutMs: 25000,
      }
    );

    assert.equal(res.ok, true, `Bridge failed: ${res.error || ''}`);
    assert.ok(res.chunks.length >= 1, 'Expected at least 1 retrieved local chunk');
    assert.equal(res.chunks[0].fileName, 'dagitim_rehberi.md');
    assert.equal(res.chunks[0].section, 'Dağıtım Rehberi > Canary Yayını');
    assert.match(res.chunks[0].text, /%15/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
