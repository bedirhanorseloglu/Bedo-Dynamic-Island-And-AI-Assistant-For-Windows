import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const { resolveBedoPaths } = createRequire(import.meta.url)('../electron/bedo-service.cjs');

test('RAG evidence selection and grounding with temporary documents', () => {
  const { pythonExe } = resolveBedoPaths();
  execFileSync(pythonExe || 'python', [
    '-X', 'utf8', '-B', path.join(import.meta.dirname, 'rag-evidence.test.py'),
  ], {
    env: { ...process.env, BEDO_DISABLE_MEM0: '1', BEDO_RAG_LLM_GRADER: '1' },
    timeout: 30000,
  });
});
