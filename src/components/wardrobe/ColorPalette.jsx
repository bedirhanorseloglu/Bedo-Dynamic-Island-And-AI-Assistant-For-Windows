import React from 'react';
import { eyePalette } from '../../wardrobe/personalization.mjs';

function Swatches({ title, colors, value, select }) {
  const current = colors.find(c => (c.hex || c.name) === value);
  return (
    <div className="closet-colors" role="group" aria-label={title}>
      <div className="closet-row"><strong>{title}</strong><span>{current?.label || value}</span></div>
      <div className="closet-swatches" style={{ '--swatch-count': colors.length }}>
        {colors.map(color => (
          <button type="button" key={color.hex || color.name} aria-label={color.label} title={color.label}
            aria-pressed={current === color} onClick={() => select(color)}>
            <i style={{ background: color.bg || color.hex }} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ColorPalette({ appearance, isTr, updateSetting }) {
  const bodyColors = [
    { name: 'Cloud', label: isTr ? 'Bulut' : 'Cloud', bg: 'radial-gradient(circle at 30% 30%, #ffffff, #d4d4d8)' },
    { name: 'Mint', label: isTr ? 'Nane' : 'Mint', bg: 'radial-gradient(circle at 30% 30%, #d1fae5, #6ee7b7)' },
    { name: 'Sky', label: isTr ? 'Gökyüzü' : 'Sky', bg: 'radial-gradient(circle at 30% 30%, #e0f2fe, #7dd3fc)' },
    { name: 'Rose', label: isTr ? 'Gül' : 'Rose', bg: 'radial-gradient(circle at 30% 30%, #fce7f3, #f9a8d4)' },
    { name: 'Classic', label: isTr ? 'Klasik' : 'Classic', bg: 'radial-gradient(circle at 30% 30%, #4b5563, #1f2937)' },
    { name: 'Night', label: isTr ? 'Gece' : 'Night', bg: 'radial-gradient(circle at 30% 30%, #3f3f46, #18181b)' },
    { name: 'Blue', label: isTr ? 'Mavi' : 'Blue', bg: 'radial-gradient(circle at 30% 30%, #3b82f6, #1d4ed8)' },
    { name: 'Purple', label: isTr ? 'Mor' : 'Purple', bg: 'radial-gradient(circle at 30% 30%, #8b5cf6, #4c1d95)' },
    { name: 'Pink', label: isTr ? 'Pembe' : 'Pink', bg: 'radial-gradient(circle at 30% 30%, #be185d, #500724)' },
    { name: 'Gold', label: isTr ? 'Altın' : 'Gold', bg: 'radial-gradient(circle at 30% 30%, #a16207, #422006)' },
  ];

  const eyeColors = eyePalette(isTr, appearance.eyeColorHex);
  return (
    <div className="closet-palette">
      <Swatches title={isTr ? 'Gövde rengi' : 'Body color'} colors={bodyColors} value={appearance.bodyColor}
        select={color => updateSetting({ bodyColor: color.name })} />
      <Swatches title={isTr ? 'Göz rengi' : 'Eye color'} colors={eyeColors} value={appearance.eyeColorHex.toLowerCase()}
        select={color => updateSetting({ eyeColorName: color.name, eyeColorHex: color.hex })} />
    </div>
  );
}
