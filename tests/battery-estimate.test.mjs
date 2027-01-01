import assert from 'node:assert/strict';
import test from 'node:test';
import { createBatteryEstimate } from '../src/hud/batteryEstimate.mjs';
import { computeBatteryChargeEta } from '../electron/battery-eta.cjs';

const battery = (level, charging = false) => ({ level, charging, chargingTime: Infinity, dischargingTime: Infinity });
const minute = 60000;

test('Windows time is preferred over browser time, and respects the charge limit', () => {
  const estimate = createBatteryEstimate();
  assert.equal(estimate({ ...battery(.6), dischargingTime: 1800 }, { systemRemainingMinutes: 110 }).minutes, 110);
  assert.equal(estimate(battery(.6, true), { systemChargeMinutes: 50, chargeLimit: 80 }).minutes, 25);
  assert.equal(estimate(battery(.8, true), null).status, 'limit-reached');
  assert.equal(estimate(battery(1, true), { batteryPresent: false }), null);
});

test('use recorded percentage changes for discharge and charge without crossing power cycles', () => {
  const estimate = createBatteryEstimate();
  assert.equal(estimate(battery(.52), null, 0).minutes, null);
  assert.equal(estimate(battery(.51), null, minute).minutes, null);
  assert.equal(estimate(battery(.5), null, 4 * minute).minutes, 100);
  assert.equal(estimate(battery(.5, true), null, 5 * minute).minutes, null);
  assert.equal(estimate(battery(.52, true), null, 7 * minute).minutes, 48);
  assert.equal(estimate(battery(.52, true), null, 27 * minute).minutes, null);
});

test('ignore stale opposite mode, invalid estimates and missing capacity', () => {
  const estimate = createBatteryEstimate();
  assert.equal(estimate(battery(.6), { mode: 'charging', status: 'ok', minutes: 45, systemRemainingMinutes: -1 }).minutes, null);
  assert.equal(estimate(battery(.6, true), { systemChargeMinutes: 65535 }).minutes, null);
  const raw = { charging: true, fullChargedCapacityMwh: 60000, remainingCapacityMwh: null, chargeRateMw: 30000 };
  assert.equal(computeBatteryChargeEta(raw).minutes, null);
  assert.equal(computeBatteryChargeEta({ ...raw, percent: 50 }).minutes, 60);
});
