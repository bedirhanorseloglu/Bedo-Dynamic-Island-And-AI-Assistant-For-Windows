import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  DEFAULT_APTABASE_APP_KEY,
  isLocalDevRuntime,
  compareSemver,
  detectVersionTransition,
  sanitizeProps,
  createTelemetryService,
} = require('../electron/telemetry.cjs');

test('default Aptabase EU key is configured', () => {
  assert.equal(DEFAULT_APTABASE_APP_KEY, 'A-EU-0545016349');
});

test('compareSemver and detectVersionTransition detect upgrades accurately', () => {
  assert.equal(compareSemver('1.0.15', '1.0.14'), 1);
  assert.equal(compareSemver('1.0.15', '1.0.15'), 0);
  assert.equal(compareSemver('1.0.14', '1.0.15'), -1);

  assert.deepEqual(detectVersionTransition('1.0.14', '1.0.15'), {
    isUpgrade: true,
    fromVersion: '1.0.14',
    toVersion: '1.0.15',
  });
  assert.deepEqual(detectVersionTransition('1.0.15', '1.0.15'), {
    isUpgrade: false,
    fromVersion: '1.0.15',
    toVersion: '1.0.15',
  });
  assert.deepEqual(detectVersionTransition('', '1.0.15'), {
    isUpgrade: false,
    fromVersion: '',
    toVersion: '1.0.15',
  });
  assert.deepEqual(detectVersionTransition('1.0.16', '1.0.15'), {
    isUpgrade: false,
    fromVersion: '1.0.16',
    toVersion: '1.0.15',
  });
});

test('sanitizeProps strips invalid values and trims strings', () => {
  assert.equal(sanitizeProps(null), undefined);
  assert.equal(sanitizeProps({ empty: '   ', obj: { a: 1 }, nan: Number.NaN }), undefined);
  assert.deepEqual(
    sanitizeProps({
      language: '  Turkish  ',
      count: 3,
      flag: true,
      ignored: undefined,
    }),
    {
      language: 'Turkish',
      count: 3,
      flag: true,
    },
  );
});

test('telemetry service tracks startup, upgrades, updates, and daily heartbeat', () => {
  const calls = [];
  const intervals = [];
  let enabled = true;

  const mockSdk = {
    initialize(key) {
      calls.push({ op: 'init', key });
      return Promise.resolve();
    },
    trackEvent(name, props) {
      calls.push({ op: 'track', name, props });
      return Promise.resolve();
    },
  };

  const telemetry = createTelemetryService({
    appKey: 'A-EU-0545016349',
    sdk: mockSdk,
    getEnabled: () => enabled,
    getVersion: () => '1.0.15',
    getLanguage: () => 'Turkish',
    setIntervalFn: (fn, ms) => {
      intervals.push({ fn, ms });
      return { id: 1, unref() {} };
    },
    clearIntervalFn: () => {},
  });

  // Before initEarly, events are ignored safely
  assert.equal(telemetry.track('app_started'), false);

  assert.equal(telemetry.initEarly(), true);
  const res = telemetry.trackStartup({ previousVersion: '1.0.14', language: 'Turkish' });
  assert.deepEqual(res, { currentVersion: '1.0.15', upgraded: true });

  telemetry.trackUpdateAvailable('1.0.16');
  telemetry.trackUpdateDownloaded('1.0.16');
  telemetry.trackOnboardingCompleted('Turkish');

  // Trigger daily heartbeat manually
  assert.equal(intervals.length, 1);
  intervals[0].fn();

  // Disable telemetry and ensure no further events fire
  enabled = false;
  assert.equal(telemetry.track('should_not_send'), false);

  assert.deepEqual(calls, [
    { op: 'init', key: 'A-EU-0545016349' },
    { op: 'track', name: 'app_started', props: { language: 'Turkish' } },
    { op: 'track', name: 'update_installed', props: { from_version: '1.0.14', to_version: '1.0.15' } },
    { op: 'track', name: 'update_available', props: { from_version: '1.0.15', to_version: '1.0.16' } },
    { op: 'track', name: 'update_downloaded', props: { from_version: '1.0.15', to_version: '1.0.16' } },
    { op: 'track', name: 'onboarding_completed', props: { language: 'Turkish' } },
    { op: 'track', name: 'daily_active', props: { language: 'Turkish' } },
  ]);

  telemetry.dispose();
});

test('isLocalDevRuntime detects defaultApp and respects BEDO_TELEMETRY_ALLOW_DEV override', () => {
  assert.equal(isLocalDevRuntime({ defaultApp: true, env: {} }), true);
  assert.equal(isLocalDevRuntime({ defaultApp: false, env: {} }), false);
  assert.equal(isLocalDevRuntime({ defaultApp: undefined, env: {} }), false);
  assert.equal(isLocalDevRuntime({ defaultApp: true, env: { BEDO_TELEMETRY_ALLOW_DEV: '1' } }), false);
});

test('telemetry service skips init, tracking, and heartbeat in local dev runtime', () => {
  const calls = [];
  const intervals = [];

  const mockSdk = {
    initialize(key) {
      calls.push({ op: 'init', key });
      return Promise.resolve();
    },
    trackEvent(name, props) {
      calls.push({ op: 'track', name, props });
      return Promise.resolve();
    },
  };

  const telemetry = createTelemetryService({
    appKey: 'A-EU-0545016349',
    sdk: mockSdk,
    isDevRuntime: true,
    getEnabled: () => true,
    getVersion: () => '1.0.15',
    getLanguage: () => 'Turkish',
    setIntervalFn: (fn, ms) => {
      intervals.push({ fn, ms });
      return { id: 1, unref() {} };
    },
    clearIntervalFn: () => {},
  });

  assert.equal(telemetry.initEarly(), false);
  assert.equal(telemetry.track('app_started'), false);
  telemetry.trackStartup({ previousVersion: '1.0.14', language: 'Turkish' });
  assert.equal(calls.length, 0);
  assert.equal(intervals.length, 0);
});
