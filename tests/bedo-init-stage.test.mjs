import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  BEDO_INIT_STAGES,
  isBedoInitialising,
  resolveBedoInitStage,
  resolveBedoStatusLabel,
  shouldKeepOrbCentered,
} from '../src/bedo/initStageState.mjs';

const require = createRequire(import.meta.url);
const { BedoService } = require('../electron/bedo-service.cjs');

test('isBedoInitialising returns true only when running, unpaused, and INITIALISING', () => {
  assert.equal(isBedoInitialising(null), false);
  assert.equal(isBedoInitialising({ running: false, paused: false, jarvisState: 'INITIALISING' }), false);
  assert.equal(isBedoInitialising({ running: true, paused: true, jarvisState: 'INITIALISING' }), false);
  assert.equal(isBedoInitialising({ running: true, paused: false, jarvisState: 'LISTENING' }), false);
  assert.equal(isBedoInitialising({ running: true, paused: false, jarvisState: 'INITIALISING' }), true);
  assert.equal(isBedoInitialising({ running: true, paused: false }), true);
});

test('resolveBedoInitStage maps canonical stages in Turkish and English', () => {
  const coreTr = resolveBedoInitStage({ initStage: 'loading_core' }, 'tr');
  assert.equal(coreTr.stage, 'loading_core');
  assert.equal(coreTr.stepIndex, 0);
  assert.equal(coreTr.totalSteps, BEDO_INIT_STAGES.length);
  assert.equal(coreTr.isRetrying, false);
  assert.equal(coreTr.label, 'Ses motoru açılıyor');

  const memEn = resolveBedoInitStage({ initStage: 'loading_memory' }, 'en');
  assert.equal(memEn.stepIndex, 1);
  assert.equal(memEn.label, 'Preparing memory');

  const connTr = resolveBedoInitStage({ initStage: 'connecting' }, 'tr');
  assert.equal(connTr.stepIndex, 2);
  assert.equal(connTr.label, 'Gemini’ye bağlanıyor');

  const fallback = resolveBedoInitStage({ initStage: null }, 'tr');
  assert.equal(fallback.stage, 'starting');
  assert.equal(fallback.stepIndex, 0);
  assert.equal(fallback.label, 'Hazırlanıyor');
});

test('resolveBedoInitStage formats retry attempts cleanly', () => {
  const retryTr = resolveBedoInitStage(
    { initStage: 'retrying', initAttempt: 2, initMaxAttempts: 3 },
    'tr'
  );
  assert.equal(retryTr.isRetrying, true);
  assert.equal(retryTr.stepIndex, 2);
  assert.equal(retryTr.label, 'Yeniden bağlanıyor (2/3)');

  const retryEn = resolveBedoInitStage(
    { initStage: 'retrying', initAttempt: 1, initMaxAttempts: 3 },
    'en'
  );
  assert.equal(retryEn.label, 'Reconnecting (1/3)');
});

test('shouldKeepOrbCentered keeps the avatar centered on focus until content needs space', () => {
  assert.equal(shouldKeepOrbCentered({ inputFocused: false, hasContent: false }), true);
  assert.equal(shouldKeepOrbCentered({ inputFocused: true, hasContent: false }), true);
  assert.equal(shouldKeepOrbCentered({ inputFocused: false, hasContent: true }), false);
  assert.equal(shouldKeepOrbCentered({ inputFocused: true, hasContent: true }), false);
});

test('resolveBedoStatusLabel shows ready-to-type instead of listening when mic is muted', () => {
  assert.equal(
    resolveBedoStatusLabel({ running: true, paused: false, jarvisState: 'LISTENING', effectiveMicMuted: false, langCode: 'tr' }),
    'Dinliyor'
  );
  assert.equal(
    resolveBedoStatusLabel({ running: true, paused: false, jarvisState: 'LISTENING', effectiveMicMuted: true, langCode: 'tr' }),
    'Yazmaya hazır'
  );
  assert.equal(
    resolveBedoStatusLabel({ running: true, paused: false, jarvisState: 'LISTENING', effectiveMicMuted: true, langCode: 'en' }),
    'Ready to type'
  );
  assert.equal(
    resolveBedoStatusLabel({ running: true, paused: false, jarvisState: 'SPEAKING', effectiveMicMuted: true, langCode: 'tr' }),
    'Konuşuyor'
  );
  assert.equal(
    resolveBedoStatusLabel({ running: true, paused: true, jarvisState: 'LISTENING', effectiveMicMuted: false, langCode: 'tr' }),
    'Uyku Modu'
  );
});

test('BedoService tracks init_stage events and clears them on LISTENING or pause', () => {
  const service = new BedoService();
  service._applyEvent({ type: 'init_stage', stage: 'loading_core', attempt: 0, max_attempts: 0 });
  assert.equal(service.getStatus().initStage, 'loading_core');

  service._applyEvent({ type: 'init_stage', stage: 'retrying', attempt: 2, max_attempts: 3 });
  assert.equal(service.getStatus().initStage, 'retrying');
  assert.equal(service.getStatus().initAttempt, 2);
  assert.equal(service.getStatus().initMaxAttempts, 3);

  service._applyEvent({ type: 'state', state: 'LISTENING' });
  assert.equal(service.getStatus().jarvisState, 'LISTENING');
  assert.equal(service.getStatus().initStage, null);
  assert.equal(service.getStatus().initAttempt, 0);

  service._applyEvent({ type: 'init_stage', stage: 'connecting' });
  assert.equal(service.getStatus().initStage, 'connecting');
  service._applyEvent({ type: 'pause_state', paused: true });
  assert.equal(service.getStatus().initStage, null);
});
