// Dates use local YYYY-MM-DD keys. Notes have a stable id and a separate position.
export function selectionOffset(previous, current) {
  if (!previous || !current || previous.id === current.id) return null;
  if (previous.position === current.position) return 0;
  return previous.position < current.position ? 8 : -8;
}
