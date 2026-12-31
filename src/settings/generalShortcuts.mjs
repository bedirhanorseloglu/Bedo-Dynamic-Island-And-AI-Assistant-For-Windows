export function generalShortcuts(langCode) {
  const tr = langCode === 'tr';
  const tabs = tr
    ? ['Ana ekran', 'Müzik', 'Bedo', 'Odak sayacı', 'Notlar', 'Takvim']
    : ['Home', 'Music', 'Bedo', 'Focus timer', 'Notes', 'Calendar'];
  return [
    { label: tr ? 'Adayı aç' : 'Open the Island', keys: ['Ctrl', 'Alt', 'T'] },
    { label: tr ? 'Adayı gizle veya göster' : 'Hide or show the Island', keys: ['Ctrl', 'Alt', 'H'] },
    { label: tr ? 'Bedo ile konuş' : 'Talk to Bedo', keys: ['Ctrl', 'Alt', 'Space'] },
    ...tabs.map((label, i) => ({ label, keys: ['Ctrl', 'Alt', 'Shift', String(i + 1)] })),
  ];
}


function normalize(value = '') {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

export function generalMatcher(query) {
  const terms = normalize(query).split(/[\s+]+/).filter(Boolean);
  const keyQuery = terms.some(term => ['ctrl', 'alt', 'shift'].includes(term));
  return (...labels) => {
    if (keyQuery) {
      const keys = labels.map(normalize);
      return terms.every(term => keys.includes(term));
    }
    const text = normalize(labels.join(' '));
    return terms.every(term => text.includes(term));
  };
}
