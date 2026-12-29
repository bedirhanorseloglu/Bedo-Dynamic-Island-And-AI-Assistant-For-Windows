import React from 'react';
import { Check, RefreshCw } from 'lucide-react';
import {
  TEXT_FONT_OPTIONS,
  CLOCK_FONT_OPTIONS,
  DEFAULT_TEXT_FONT_INDEX,
  DEFAULT_CLOCK_FONT_INDEX,
  getTextFontOption,
  getClockFontOption,
} from '../../typography';

export default function TypographyPage({ langCode, textFontIndex, numberFontIndex, selectTextFont, selectNumberFont }) {
          const activeTextFont = getTextFontOption(textFontIndex);
          const activeNumFont = getClockFontOption(numberFontIndex);
          const isDefault = textFontIndex === DEFAULT_TEXT_FONT_INDEX && numberFontIndex === DEFAULT_CLOCK_FONT_INDEX;

          return (
            <div className="settings-page-body typo-lg-page">
              {/* Liquid Glass Hero */}
              <section className="typo-lg-hero">
                <div className="typo-lg-hero-glow" aria-hidden="true" />
                <div className="ai-lg-hero-copy">
                  <span className="typo-lg-eyebrow">
                    {langCode === 'tr' ? 'YAZI TİPİ & OKUNABİLİRLİK' : 'TYPOGRAPHY & READABILITY'}
                  </span>
                  <h2>
                    {langCode === 'tr' ? 'Tipografi' : 'Typography'}{' '}
                    <span>{langCode === 'tr' ? '& Saat Stili' : '& Clock Style'}</span>
                  </h2>
                  <p>
                    {langCode === 'tr'
                      ? 'Seçtiğiniz yazı tipleri Ada, Ayarlar ve tüm sayısal göstergelerde anlık olarak güncellenir.'
                      : 'Selected fonts update instantaneously across the Island, Settings, and all numeric readouts.'}
                  </p>
                </div>
                <div className="ai-lg-hero-action">
                  <div className="typo-lg-live-pill">
                    <span style={{ fontFamily: activeTextFont?.family }}>Ag</span>
                    <strong style={{ fontFamily: activeNumFont?.family }}>12:34</strong>
                  </div>
                  <button
                    type="button"
                    className="agents-lg-connect-btn"
                    disabled={isDefault}
                    onClick={() => {
                      selectTextFont(DEFAULT_TEXT_FONT_INDEX);
                      selectNumberFont(DEFAULT_CLOCK_FONT_INDEX);
                    }}
                  >
                    <RefreshCw size={13} />
                    <span>{langCode === 'tr' ? 'Varsayılana Sıfırla' : 'Reset to Default'}</span>
                  </button>
                </div>
              </section>

              {/* Interface Text */}
              <section className="ai-lg-card">
                <div className="wardrobe-lg-group-head">
                  <strong>{langCode === 'tr' ? 'Arayüz Metni' : 'Interface Text'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Etiketler, menüler, kartlar ve açıklamalar için yazı tipi.'
                      : 'Font used for labels, menus, cards, and descriptions.'}
                  </span>
                </div>
                <div className="typo-lg-grid">
                  {TEXT_FONT_OPTIONS.map((font, index) => {
                    const active = textFontIndex === index;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        className={`typo-lg-tile ${active ? 'is-active' : ''}`}
                        onClick={() => selectTextFont(index)}
                        aria-pressed={active}
                      >
                        {active && (
                          <span className="typo-lg-check">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                        <span className="typo-lg-preview" style={{ fontFamily: font.family }}>Ag</span>
                        <strong className="typo-lg-name">{font.name}</strong>
                        <span className="typo-lg-sample" style={{ fontFamily: font.family }}>
                          {langCode === 'tr' ? 'Hızlı kahverengi tilki' : 'The quick brown fox'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Numbers & Clock */}
              <section className="ai-lg-card">
                <div className="wardrobe-lg-group-head">
                  <strong>{langCode === 'tr' ? 'Sayılar ve Saat' : 'Numbers & Clock'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Ana Sayfa saati, zamanlayıcılar, tarihler ve sayısal göstergeler bunu takip eder.'
                      : 'Shared with the Home clock; timers, dates, and numeric readouts follow it.'}
                  </span>
                </div>
                <div className="typo-lg-grid">
                  {CLOCK_FONT_OPTIONS.map((font, index) => {
                    const active = numberFontIndex === index;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        className={`typo-lg-tile ${active ? 'is-active' : ''}`}
                        onClick={() => selectNumberFont(index)}
                        aria-pressed={active}
                      >
                        {active && (
                          <span className="typo-lg-check">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                        <span
                          className="typo-lg-num-preview"
                          style={{ fontFamily: font.family, fontWeight: font.weight }}
                        >
                          12:34
                        </span>
                        <strong className="typo-lg-name">{font.name}</strong>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Code Font Note */}
              <section className="ai-lg-card">
                <div className="settings-row no-border">
                  <div className="row-left-with-icon">
                    <span className="typo-lg-code-badge">&lt;/&gt;</span>
                    <div className="row-text-col">
                      <strong>{langCode === 'tr' ? 'Kod ve Teknik Değerler' : 'Code and Technical Values'}</strong>
                      <span>
                        {langCode === 'tr'
                          ? 'JetBrains Mono · Uygulama genelinde sabit kullanılır.'
                          : 'JetBrains Mono · Consistent throughout the app.'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          );
}
