export const release111 = {
  version: '1.1.1',
  date: '2027-01-01',
  headline: { tr: 'Küçük ayrıntılar, daha net bir görünüm.', en: 'Small details, a clearer view.' },
  highlights: [
    {
      id: 'focus-tick', preset: 'focus-tick',
      title: { tr: 'Son dakikaya kadar', en: 'Down to the second' },
      subtitle: {
        tr: 'Odak sayacında yalnızca değişen rakamlar hareket eder, son dakikada turuncu ışık belirginleşir.',
        en: 'Only the digits that change move, and the amber glow deepens in the last minute.'
      },
      howTo: {
        tr: ['Ada’da bir Odak oturumu başlat.', 'Ada’yı küçült ve son dakikaya girerken sayacı izle.'],
        en: ['Start a focus session on the Island.', 'Collapse the Island and watch the timer enter the final minute.']
      }
    },
    {
      id: 'preview-pin', preset: 'preview-pin',
      title: { tr: 'Adım adım önizle', en: 'See each step' },
      subtitle: {
        tr: 'Yenilikler’de uygulamayı aradığın andan sabitlediğin ana kadar her adımı artık eksiksiz görebilirsin.',
        en: 'The updated preview shows every step from searching for an app to pinning it.'
      },
      howTo: {
        tr: ['Önizlemede Ara’yı seç.', 'Sabitle’ye dokun ve uygulamanın yanındaki onay işaretini gör.'],
        en: ['Select Search in the preview.', 'Choose Pin to see the checkmark beside the app.']
      }
    }
  ]
};
