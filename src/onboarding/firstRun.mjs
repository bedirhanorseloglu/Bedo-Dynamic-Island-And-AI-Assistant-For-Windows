export function finishSetup(firstRun, tour, now = Date.now()) {
  if (!firstRun && !tour) return {};
  return {
    onboardingCompleted: true,
    islandTourCompleted: !tour,
    // On first launch the Island already listens for onboarding completion.
    replayIslandTour: tour && !firstRun ? now : 0,
  };
}

export { tourSteps } from './tourContent.mjs';
