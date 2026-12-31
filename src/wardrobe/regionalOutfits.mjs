// Shared metadata for the calendar gallery, studio lighting and Island headroom.
function design(id, region, tr, en, color) {
  return { id, category: 'seasonal', region, label: { tr, en }, color };
}

export const REGIONAL_DESIGNS = [
  design('TrCarnation', 'TR', 'Kırmızı karanfil', 'Red carnation', '#d04655'),
  design('TrBalloons', 'TR', 'Bayram balonları', 'Festive balloons', '#fd7780'),
  design('TrSport', 'TR', 'Spor bandı', 'Athletic headband', '#ed384a'),
  design('TrLaurel', 'TR', 'Zafer çelengi', 'Victory wreath', '#edb95c'),
  design('UsHarvest', 'US', 'Hasat şapkası', 'Harvest hat', '#ed8c32'),
  design('GbFire', 'GB', 'Alev tacı', 'Bonfire crown', '#ff8e38'),
  design('GbPoppy', 'GB', 'Gelincik', 'Remembrance poppy', '#dd3543'),
  design('FrMusic', 'FR', 'Melodi', 'Melody', '#749aff'),
  design('DeWorker', 'DE', 'Emek bareti', 'Labor helmet', '#e66546'),
  design('JpKabuto', 'JP', 'Kabuto', 'Kabuto helmet', '#dfad50'),
  design('BrVisor', 'BR', 'Brezilya siperi', 'Brazil visor', '#36c77e'),
  design('BrStraw', 'BR', 'Hasır şapka', 'Straw hat', '#e9ba62'),
  design('CaMaple', 'CA', 'Akçaağaç beresi', 'Maple toque', '#ea4255'),
  design('ItCockade', 'IT', 'Üç renkli kokart', 'Tricolor rosette', '#32b78b'),
  design('MxBell', 'MX', 'Özgürlük çanı', 'Independence bell', '#edb954'),
  design('InWheel', 'IN', 'Çakra bandı', 'Chakra band', '#ff9950'),
];
