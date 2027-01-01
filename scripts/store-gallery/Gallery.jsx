import React from 'react'
import {createRoot} from 'react-dom/client'
import '../../src/base.css'
import '../../src/typography.css'
import '../../src/theme/light-shell-and-hud.css'
import '../../src/theme/light-island-tabs.css'
import {LanguageProvider} from '../../src/i18n'
import {resolveRoboAppearance} from '../../src/roboAppearance.mjs'
import {previewCatalog} from '../../src/releases/previewCatalog.mjs'
import * as current from '../../src/components/whats-new/Release1015Scenes'
import * as legacy from '../../src/components/whats-new/ReleaseLegacyRealScenes'
import * as archive from '../../src/components/whats-new/ReleaseArchiveScenes'
import {frames} from './frames.mjs'
import './gallery.css'
import '../../src/components/whats-new/preview-player.css'

const args = new URLSearchParams(location.search)
const lang = args.get('lang')
const [file,preset,step,hue,tag,headline,body] = frames[Number(args.get('index'))]
const t = pair => pair[lang === 'tr' ? 0 : 1]
const Scene = {...current,...legacy,...archive}[previewCatalog[preset].component]
const appearance = resolveRoboAppearance({})
document.documentElement.lang = lang
createRoot(document.getElementById('root')).render(
 <LanguageProvider language={lang}>
  <main className="store-shot" data-frame={file} style={{'--h':hue,...appearance.cssVars}}>
   <div className="silk" aria-hidden="true"><i/><i/><i/></div>
   <div className="product wn-player"><Scene {...appearance} appearance={appearance} langCode={lang} step={step}/></div>
   <div className="pitch"><strong>{t(tag)}</strong><h1>{t(headline)}</h1><p>{t(body)}</p></div>
  </main>
 </LanguageProvider>
)
