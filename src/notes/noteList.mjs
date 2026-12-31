export function noteListEntry(note, fallback) {
  const [label, detail] = String(note.text ?? '').trim().split(/\n\s*/, 2);
  const files = note.attachments || [];
  return {
    label: label?.trim() || fallback,
    detail: detail?.trim() || files[0]?.name || '',
    hasFiles: files.length > 0,
  };
}

export function nextNoteIndex(key, index, count) {
  if (!count) return null;
  switch (key) {
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'ArrowUp': return (index + count - 1) % count;
    case 'ArrowDown': return (index + 1) % count;
    default: return null;
  }
}
