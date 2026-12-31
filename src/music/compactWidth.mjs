export function compactWidth(titleWidth) {
  // The shell adds 18px to the body width. Allow for the cover, gap and insets.
  const content = Math.ceil(titleWidth) + 24 + 9 + 12 + 16
  return Math.max(222, Math.min(322, content - 18))
}
