import { useCallback, useEffect, useRef, useState } from 'react';
import { createBatteryEstimate } from './batteryEstimate.mjs';

export function useBatteryEstimate(expanded, known, setKnown, setCharging) {
  const [eta, setEta] = useState(null);
  const current = useRef(null);
  const [estimate] = useState(() => createBatteryEstimate());
  const request = useRef(0);
  const retry = useRef(null);

  const refresh = useCallback(async function read(battery, attempt = -1) {
    current.current = battery;
    clearTimeout(retry.current);
    retry.current = null;
    const token = ++request.current;
    const charging = battery.charging;
    let result;
    try { result = await window.twocode?.getBatteryChargeEta?.({ force: true }); } catch {}
    if (token !== request.current || charging !== battery.charging) return;
    const value = estimate(battery, result);
    setEta(value);
    if (result?.batteryPresent === false) {
      setKnown(false);
      setCharging(false);
      return;
    }
    // After plugging in, some controllers need a few seconds to report power.
    const delay = [800, 2000, 4500][attempt];
    if (delay && value?.status === 'unavailable') {
      retry.current = setTimeout(() => read(battery, attempt + 1), delay);
    }
  }, [estimate, setKnown, setCharging]);

  useEffect(() => () => {
    ++request.current;
    clearTimeout(retry.current);
    current.current = null;
  }, []);

  useEffect(() => {
    if (!expanded || !known) return;
    const pull = () => { if (current.current) refresh(current.current); };
    if (!retry.current) pull();
    const timer = setInterval(pull, 15000);
    return () => clearInterval(timer);
  }, [expanded, known, refresh]);

  return [eta, setEta, refresh];
}
