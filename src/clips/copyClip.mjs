export async function copyClip(bridge, clip) {
  if (!clip || !bridge) return false;
  try {
    if (await bridge.copyClip?.(clip)) return true;
    if (clip.kind === 'image' || !clip.text) return false;
    return Boolean(await bridge.copyText?.(clip.text));
  } catch {
    return false;
  }
}
