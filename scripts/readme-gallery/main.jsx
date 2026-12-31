import React from 'react';
import { createRoot } from 'react-dom/client';
import Gallery from './Gallery';

const lang = new URLSearchParams(location.search).get('lang') === 'tr' ? 'tr' : 'en';
createRoot(document.getElementById('root')).render(
  <Gallery initialLang={lang} initialPreset={location.hash.slice(1)}/>
);
