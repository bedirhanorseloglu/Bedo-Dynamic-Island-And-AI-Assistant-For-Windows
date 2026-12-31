export const expressions = [
  ['happy', 'Mutlu', 'Happy'],
  ['inlove', 'Âşık', 'In love'],
  ['curious', 'Meraklı', 'Curious'],
  ['focus-arc', 'Odaklı', 'Focused'],
  ['wink', 'Göz kırp', 'Wink'],
  ['sad', 'Üzgün', 'Sad'],
  ['dizzy', 'Başı dönmüş', 'Dizzy'],
  ['dnd-sleep', 'Uykulu', 'Sleepy'],
  ['thinking', 'Düşünüyor', 'Thinking'],
];

export const behaviors = [
  ['roboEyesVisible', 'Adada gözleri göster', 'Show eyes in the Island'],
  ['blinkingEnabled', 'Doğal göz kırpma', 'Natural blinking'],
  ['soundEffects', 'Ses efektleri', 'Sound effects'],
];

const eyes = [
  ['White', '#ffffff', 'Beyaz', 'White'],
  ['Blue', '#7dd3fc', 'Açık mavi', 'Light blue'],
  ['Sky', '#38bdf8', 'Mavi', 'Sky'],
  ['Mint', '#a7f3d0', 'Açık nane', 'Light mint'],
  ['Mint', '#34d399', 'Nane', 'Mint'],
  ['Purple', '#c4b5fd', 'Lila', 'Lilac'],
  ['Violet', '#a78bfa', 'Mor', 'Violet'],
  ['Pink', '#f9a8d4', 'Açık pembe', 'Light pink'],
  ['Rose', '#f472b6', 'Pembe', 'Rose'],
  ['Yellow', '#fef08a', 'Sarı', 'Yellow'],
  ['Amber', '#fbbf24', 'Kehribar', 'Amber'],
];

export function eyePalette(isTr, currentHex) {
  const colors = eyes.map(([name, hex, tr, en]) => ({ name, hex, label: isTr ? tr : en }));
  const hex = currentHex?.toLowerCase();
  if (/^#[a-f0-9]{6}$/.test(hex) && !colors.some(c => c.hex === hex)) {
    colors.push({ name: 'Custom', hex, label: isTr ? 'Özel' : 'Custom' });
  }
  return colors;
}
