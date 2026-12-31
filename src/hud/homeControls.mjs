export function hardwareControls(status, performanceModes, gpuModes) {
  if (status.ghelperInstalled === false) return [];
  return [
    ['perf', status.performanceMode, performanceModes, 'topbar.ghelperPerf'],
    ['gpu', status.gpuMode, gpuModes, 'topbar.ghelperGpu'],
  ].map(([kind, value, modes, label]) => {
    const index = Object.hasOwn(modes, value) ? value : 0;
    return { ...modes[index], kind, label, nameKey: `ghelper.${kind}.${index}` };
  });
}
