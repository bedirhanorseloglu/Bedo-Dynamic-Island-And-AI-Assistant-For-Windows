import { REGIONAL_DESIGNS } from './regionalOutfits.mjs';
// Pure catalog of classic and holiday/special-day outfits for Bedo Wardrobe.

export const OUTFIT_CATALOG = [
  // ---- Classic Everyday Outfits ----
  {
    id: 'None',
    category: 'classic',
    label: { tr: 'Sade', en: 'Original' },
  },
  {
    id: 'Crown',
    category: 'classic',
    label: { tr: 'Taç', en: 'Crown' },
  },
  {
    id: 'Sunglasses',
    category: 'classic',
    label: { tr: 'Güneş gözlüğü', en: 'Sunglasses' },
  },
  {
    id: 'RoundGlasses',
    category: 'classic',
    label: { tr: 'Yuvarlak gözlük', en: 'Round glasses' },
  },
  {
    id: 'Headphones',
    category: 'classic',
    label: { tr: 'Kulaklık', en: 'Headphones' },
  },
  {
    id: 'Beanie',
    category: 'classic',
    label: { tr: 'Bere', en: 'Beanie' },
  },
  {
    id: 'Party hat',
    category: 'classic',
    label: { tr: 'Parti şapkası', en: 'Party hat' },
  },
  {
    id: 'Halo',
    category: 'classic',
    label: { tr: 'Hale', en: 'Halo' },
  },
  {
    id: 'Bowtie',
    category: 'classic',
    label: { tr: 'Papyon', en: 'Bowtie' },
  },
  {
    id: 'Sprout',
    category: 'classic',
    label: { tr: 'Filiz', en: 'Sprout' },
  },

  { id: 'Pilot', category: 'characters', label: { tr: 'Pilot', en: 'Pilot' } },
  { id: 'Cat', category: 'characters', label: { tr: 'Kedi', en: 'Cat' } },
  { id: 'Chef', category: 'characters', label: { tr: 'Şef', en: 'Chef' } },
  { id: 'Cowboy', category: 'characters', label: { tr: 'Kovboy', en: 'Cowboy' } },
  { id: 'Frog', category: 'characters', label: { tr: 'Kurbağa', en: 'Frog' } },
  { id: 'Graduate', category: 'characters', label: { tr: 'Mezun', en: 'Graduate' } },
  { id: 'Sailor', category: 'characters', label: { tr: 'Denizci', en: 'Sailor' } },
  { id: 'Bunny', category: 'characters', label: { tr: 'Tavşan', en: 'Bunny' } },
  { id: 'Builder', category: 'characters', label: { tr: 'Usta', en: 'Builder' } },
  { id: 'Magician', category: 'characters', label: { tr: 'Sihirbaz', en: 'Magician' } },

  // ---- Special Days & Regional Outfits ----
  ...REGIONAL_DESIGNS,
  {
    id: 'TrFlag',
    category: 'seasonal',
    label: { tr: 'Ay-Yıldız Şapka', en: 'Crescent Cap' },
    region: 'TR',
  },
  {
    id: 'TrRibbon',
    category: 'seasonal',
    label: { tr: 'Anma Kurdelesi', en: 'Memorial Ribbon' },
    region: 'TR',
  },
  {
    id: 'Santa',
    category: 'seasonal',
    label: { tr: 'Yılbaşı Şapkası', en: 'Winter Hat' },
    region: 'GLOBAL',
  },
  {
    id: 'Witch',
    category: 'seasonal',
    label: { tr: 'Cadı Şapkası', en: 'Witch Hat' },
    region: 'GLOBAL',
  },
  {
    id: 'HeartBand',
    category: 'seasonal',
    label: { tr: 'Kalp Taç', en: 'Heart Band' },
    region: 'GLOBAL',
  },
  {
    id: 'StarCap',
    category: 'seasonal',
    label: { tr: 'Yıldız Şapka', en: 'Star Cap' },
    region: 'US',
  },
  {
    id: 'FrBeret',
    category: 'seasonal',
    label: { tr: 'Fransız Beresi', en: 'Beret' },
    region: 'FR',
  },
  {
    id: 'DeRibbon',
    category: 'seasonal',
    label: { tr: 'Birlik Kurdelesi', en: 'Unity Ribbon' },
    region: 'DE',
  },
  {
    id: 'Sakura',
    category: 'seasonal',
    label: { tr: 'Sakura Çiçeği', en: 'Sakura Blossom' },
    region: 'JP',
  },
];

export function getOutfitDefinition(id) {
  const normalized = !id || id === 'Best' ? 'None' : id;
  return OUTFIT_CATALOG.find((item) => item.id === normalized) || OUTFIT_CATALOG[0];
}

export function getOutfitLabel(id, lang = 'tr') {
  const def = getOutfitDefinition(id);
  return def.label[lang === 'tr' ? 'tr' : 'en'] || def.id;
}

export function getOutfitsByCategory(category = 'classic') {
  return OUTFIT_CATALOG.filter((item) => item.category === category);
}
