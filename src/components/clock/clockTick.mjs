import { buildClockRenderTokens } from './heroClockLayout.mjs';

export function changedClockParts(previous, current, useProportionalGroups) {
  if (!previous || previous === current || !/^\d{1,2}:\d{2}(:\d{2})?$/.test(current) ||
      previous.replace(/\d/g, '#') !== current.replace(/\d/g, '#')) return [];

  const parts = time => buildClockRenderTokens(time, { useProportionalGroups })
    .filter(token => token.type !== 'colon');
  const before = parts(previous);
  return parts(current).flatMap(({ value }, index) => before[index].value === value ? [] : [index]);
}
