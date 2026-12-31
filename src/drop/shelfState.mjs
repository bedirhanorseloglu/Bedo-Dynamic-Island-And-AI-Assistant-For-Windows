export const emptyShelf = { files: [], loaded: false, received: null };

export function updateShelf(state, { type, files }) {
  if (type === 'settle') return { ...state, received: null };
  if (!Array.isArray(files) || (type === 'initial' && state.loaded)) return state;
  const known = new Set(state.files.map(file => file.id));
  const added = type === 'initial' ? null : files.find(file => file.id && !known.has(file.id));
  // The change event and the IPC reply can both describe the same addition.
  const received = added?.id ?? (files.some(file => file.id === state.received) ? state.received : null);
  return { files, loaded: true, received };
}
