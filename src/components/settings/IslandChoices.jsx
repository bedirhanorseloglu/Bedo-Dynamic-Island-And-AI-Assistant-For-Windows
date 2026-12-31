import React from 'react';

export function indicatorOptions(langCode) {
  const l = (tr, en) => langCode === 'tr' ? tr : en;
  return [
    ['Nothing', l('Yok', 'None')], ['Time', l('Saat', 'Time')], ['Battery', l('Pil', 'Battery')],
    ['Date', l('Tarih', 'Date')], ['Unread', l('Okunmamış', 'Unread')],
  ];
}

export default function Choices({ label, value, options, select }) {
  return (
    <div className="island-choices" role="group" aria-label={label}>
      {options.map(([key, name]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => select(key)}>
          {name}
        </button>
      ))}
    </div>
  );
}
