import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveUpdateTilePresentation } from '../src/components/control-menu/controlMenuState.mjs';

test('resolveUpdateTilePresentation returns default idle metadata', () => {
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'idle' }, langCode: 'tr', defaultLabel: 'Güncellemeler' }),
    { statusClass: '', iconKind: 'refresh', spinning: false, label: 'Güncellemeler' }
  );
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: undefined, langCode: 'en', defaultLabel: 'Updates' }),
    { statusClass: '', iconKind: 'refresh', spinning: false, label: 'Updates' }
  );
});

test('resolveUpdateTilePresentation handles checking and downloading states', () => {
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'checking' }, langCode: 'tr', defaultLabel: 'Güncellemeler' }),
    { statusClass: 'is-update-busy', iconKind: 'refresh', spinning: true, label: 'Kontrol...' }
  );
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'checking' }, langCode: 'en', defaultLabel: 'Updates' }),
    { statusClass: 'is-update-busy', iconKind: 'refresh', spinning: true, label: 'Checking...' }
  );
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'downloading', percent: 42 }, langCode: 'tr', defaultLabel: 'Güncellemeler' }),
    { statusClass: 'is-update-busy', iconKind: 'refresh', spinning: true, label: '%42' }
  );
});

test('resolveUpdateTilePresentation handles downloaded and up-to-date states', () => {
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'downloaded', version: '1.0.15' }, langCode: 'tr', defaultLabel: 'Güncellemeler' }),
    { statusClass: 'is-update-ready', iconKind: 'refresh', spinning: false, label: 'v1.0.15 Kur' }
  );
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'downloaded', version: '1.0.15' }, langCode: 'en', defaultLabel: 'Updates' }),
    { statusClass: 'is-update-ready', iconKind: 'refresh', spinning: false, label: 'Install v1.0.15' }
  );
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'up-to-date' }, langCode: 'tr', defaultLabel: 'Güncellemeler' }),
    { statusClass: 'is-update-current', iconKind: 'check', spinning: false, label: 'Güncel' }
  );
  assert.deepEqual(
    resolveUpdateTilePresentation({ updateState: { state: 'up-to-date' }, langCode: 'en', defaultLabel: 'Updates' }),
    { statusClass: 'is-update-current', iconKind: 'check', spinning: false, label: 'Up to date' }
  );
});
