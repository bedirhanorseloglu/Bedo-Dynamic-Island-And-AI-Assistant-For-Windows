import { resolveRoboAppearance } from '../roboAppearance.mjs';
import { getOutfitDefinition } from './outfitCatalog.mjs';
import { detectUserCountry, getActiveHoliday } from './holidayCatalog.mjs';

export function wardrobeState(settings, preview, date = new Date()) {
  const appearance = resolveRoboAppearance(settings);
  const saved = getOutfitDefinition(appearance.outfit);
  const country = detectUserCountry({ countryCode: settings.countryCode || 'AUTO' });
  const holiday = appearance.seasonalOutfits ? getActiveHoliday(country, date) : null;
  const current = holiday?.outfit || saved.id;
  return {
    saved, country, holiday, current,
    appearance: { ...appearance, outfit: preview || current },
  };
}
