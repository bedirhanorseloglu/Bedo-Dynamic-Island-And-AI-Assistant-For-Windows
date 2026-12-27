export function shouldUseProportionalClockGroups({
  size = 'hero',
  animateDigits = false,
  dimPrefixCount = 0,
  timeStr = '',
} = {}) {
  return (
    size !== 'focus' &&
    !animateDigits &&
    Number(dimPrefixCount || 0) <= 0 &&
    String(timeStr || '').length < 7
  );
}

export function buildClockRenderTokens(timeStr = '', { useProportionalGroups = false } = {}) {
  const str = String(timeStr || '');
  const tokens = [];

  if (!useProportionalGroups) {
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      if (ch === ':') {
        tokens.push({ type: 'colon', value: ':', index: i });
      } else {
        tokens.push({ type: 'digit', value: ch, index: i });
      }
    }
    return tokens;
  }

  let run = '';
  let runStart = 0;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === ':') {
      if (run) {
        tokens.push({ type: 'group', value: run, startIndex: runStart });
        run = '';
      }
      tokens.push({ type: 'colon', value: ':', index: i });
    } else {
      if (!run) runStart = i;
      run += ch;
    }
  }
  if (run) {
    tokens.push({ type: 'group', value: run, startIndex: runStart });
  }
  return tokens;
}
