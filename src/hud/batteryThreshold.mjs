export function crossedLowBattery(previous, current) {
  return Number.isFinite(previous) && previous > 20 && previous <= 100 &&
    Number.isFinite(current) && current >= 0 && current <= 20;
}
