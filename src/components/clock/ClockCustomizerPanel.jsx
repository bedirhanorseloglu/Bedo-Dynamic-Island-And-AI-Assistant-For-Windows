import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, Hash, Palette, Pipette, RotateCcw, Type } from 'lucide-react';
import {
  CLOCK_FONT_OPTIONS,
  TEXT_FONT_OPTIONS,
  getClockFontOption,
  getTextFontOption,
} from '../../typography';
import { DEFAULT_CLOCK_SIZE_PERCENT, normalizeClockSizePercent } from './clockScale.mjs';
import {
  CLOCK_COLOR_PRESETS,
  CLOCK_CUSTOMIZER_TABS,
  formatActiveTabSummary,
  getNextClockFontIndex,
  isClockCustomized,
  normalizeCustomizerTab,
  resolveClockColorSelection,
} from './clockCustomizerState.mjs';
import './clock-customizer.css';

const TAB_ITEMS = [
  { id: 'numeral', icon: Hash, labelKey: 'customizer.tabNumeral' },
  { id: 'text', icon: Type, labelKey: 'customizer.tabTextFont' },
  { id: 'color', icon: Palette, labelKey: 'customizer.tabColor' },
  { id: 'format', icon: Clock, labelKey: 'customizer.tabFormat' },
];

export default function ClockCustomizerPanel({
  clockFontIndex,
  onSelectFont,
  textFontIndex,
  onSelectTextFont,
  clockSizePercent,
  onChangeSizePercent,
  onResetSize,
  clockColor,
  userPickedClockColor,
  onSelectPresetColor,
  onSelectAdaptiveColor,
  onSelectCustomColor,
  clock24Hour,
  onChangeClock24Hour,
  clockShowSeconds,
  onToggleShowSeconds,
  onResetAll,
  onDone,
  t,
}) {
  const [activeTab, setActiveTab] = useState('numeral');
  const currentTab = normalizeCustomizerTab(activeTab);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDone?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDone]);

  const activeFont = getClockFontOption(clockFontIndex);
  const activeTextFont = getTextFontOption(textFontIndex);
  const colorSelection = resolveClockColorSelection({ clockColor, userPickedClockColor });
  const customized = isClockCustomized({
    clockFontIndex,
    textFontIndex,
    clockSizePercent,
    userPickedClockColor,
    clock24Hour,
    clockShowSeconds,
  });

  const summaryText = formatActiveTabSummary({
    activeTab: currentTab,
    fontName: activeFont.name,
    textFontName: activeTextFont.name,
    sizePercent: clockSizePercent,
    colorSelection,
    clock24Hour,
    clockShowSeconds,
    t,
  });

  const handleTabKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const idx = CLOCK_CUSTOMIZER_TABS.indexOf(currentTab);
    const nextIdx = getNextClockFontIndex(idx, delta, CLOCK_CUSTOMIZER_TABS.length);
    setActiveTab(CLOCK_CUSTOMIZER_TABS[nextIdx]);
  };

  const handleFontKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = getNextClockFontIndex(clockFontIndex, delta, CLOCK_FONT_OPTIONS.length);
    onSelectFont?.(nextIdx);
  };

  const handleTextFontKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = getNextClockFontIndex(textFontIndex, delta, TEXT_FONT_OPTIONS.length);
    onSelectTextFont?.(nextIdx);
  };

  return (
    <div
      className="clock-customizer-panel"
      role="region"
      aria-label={t('customizer.panelAria')}
    >
      <div className="cc-header">
        <div
          className="cc-tab-bar"
          role="tablist"
          aria-label={t('customizer.panelAria')}
          onKeyDown={handleTabKeyDown}
        >
          {TAB_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`cc-tab-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                {isActive && (
                  <motion.span
                    layoutId="clock-customizer-tab-pill"
                    className="cc-tab-active-pill"
                    transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                    aria-hidden="true"
                  />
                )}
                <span className="cc-tab-content">
                  <Icon size={12} strokeWidth={2} />
                  <span>{t(item.labelKey)}</span>
                </span>
              </button>
            );
          })}
        </div>

        <span
          className="cc-header-status"
          title={summaryText}
          style={
            currentTab === 'text'
              ? { fontFamily: activeTextFont.family }
              : currentTab === 'numeral'
                ? { fontFamily: activeFont.family }
                : undefined
          }
        >
          {summaryText}
        </span>

        <div className="cc-header-actions">
          {customized && (
            <button
              type="button"
              className="cc-reset-btn"
              onClick={onResetAll}
              title={t('customizer.resetAll')}
              aria-label={t('customizer.resetAll')}
            >
              <RotateCcw size={12} strokeWidth={2.1} />
            </button>
          )}
          <button
            type="button"
            className="cc-done-btn"
            onClick={onDone}
          >
            {t('customizer.done')}
          </button>
        </div>
      </div>

      <div className="cc-stage">
        <AnimatePresence mode="wait" initial={false}>
          {currentTab === 'numeral' && (
            <motion.div
              key="numeral"
              role="tabpanel"
              className="cc-pane cc-pane-font"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="cc-font-grid" onKeyDown={handleFontKeyDown}>
                {CLOCK_FONT_OPTIONS.map((font, idx) => {
                  const isSelected = clockFontIndex === idx;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      className={`cc-font-tile ${isSelected ? 'is-selected' : ''}`}
                      style={{
                        fontFamily: font.family,
                        fontWeight: font.weight,
                        fontSize: font.pillFontSize,
                      }}
                      title={font.name}
                      aria-label={font.name}
                      aria-pressed={isSelected}
                      onClick={() => onSelectFont?.(idx)}
                    >
                      12
                    </button>
                  );
                })}
              </div>

              <span className="cc-divider" aria-hidden="true" />

              <div className="cc-size-group">
                <span className="cc-scale-glyph is-sm" aria-hidden="true">A</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={clockSizePercent}
                  style={{ '--clock-slider-fill': `${clockSizePercent}%` }}
                  onChange={(event) => onChangeSizePercent?.(normalizeClockSizePercent(event.target.value))}
                  className="cc-size-slider"
                  aria-label={t('customizer.clockSize')}
                />
                <span className="cc-scale-glyph is-lg" aria-hidden="true">A</span>
                <button
                  type="button"
                  className={`cc-size-value ${clockSizePercent !== DEFAULT_CLOCK_SIZE_PERCENT ? 'is-modified' : ''}`}
                  title={t('customizer.resetSize')}
                  onClick={onResetSize}
                >
                  {clockSizePercent}%
                </button>
              </div>
            </motion.div>
          )}

          {currentTab === 'text' && (
            <motion.div
              key="text"
              role="tabpanel"
              className="cc-pane cc-pane-text-font"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="cc-text-font-grid" onKeyDown={handleTextFontKeyDown}>
                {TEXT_FONT_OPTIONS.map((font, idx) => {
                  const isSelected = textFontIndex === idx;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      className={`cc-text-font-tile ${isSelected ? 'is-selected' : ''}`}
                      style={{ fontFamily: font.family }}
                      title={font.name}
                      aria-label={font.name}
                      aria-pressed={isSelected}
                      onClick={() => onSelectTextFont?.(idx)}
                    >
                      <span className="cc-text-font-specimen">Aa</span>
                      <span className="cc-text-font-name">{font.name}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {currentTab === 'color' && (
            <motion.div
              key="color"
              role="tabpanel"
              className="cc-pane cc-pane-color"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                type="button"
                className={`cc-adaptive-btn ${colorSelection.mode === 'adaptive' ? 'is-selected' : ''}`}
                aria-pressed={colorSelection.mode === 'adaptive'}
                title={t('customizer.coverAdaptive')}
                onClick={onSelectAdaptiveColor}
              >
                <span className="cc-adaptive-orb" aria-hidden="true" />
                <span>{t('customizer.adaptiveShort')}</span>
              </button>

              <span className="cc-divider" aria-hidden="true" />

              <div className="cc-swatch-strip">
                {CLOCK_COLOR_PRESETS.map((preset) => {
                  const isSelected =
                    colorSelection.mode === 'preset' && colorSelection.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`cc-swatch-dot ${isSelected ? 'is-selected' : ''}`}
                      style={{ '--swatch-color': preset.hex }}
                      title={t(`customizer.color.${preset.id}`)}
                      aria-label={t('customizer.clockColor', { hex: preset.hex })}
                      aria-pressed={isSelected}
                      onClick={() => onSelectPresetColor?.(preset.hex)}
                    />
                  );
                })}
              </div>

              <span className="cc-divider" aria-hidden="true" />

              <label
                className={`cc-custom-color-btn ${colorSelection.mode === 'custom' ? 'is-selected' : ''}`}
                title={t('customizer.pickCustomColor')}
              >
                <input
                  type="color"
                  value={clockColor}
                  aria-label={t('customizer.pickCustomColorAria')}
                  onChange={(event) => onSelectCustomColor?.(event.target.value)}
                />
                <span
                  className="cc-custom-dot"
                  style={colorSelection.mode === 'custom' ? { background: clockColor } : undefined}
                  aria-hidden="true"
                >
                  <Pipette size={10} strokeWidth={2.2} />
                </span>
                <span>{t('customizer.customShort')}</span>
              </label>
            </motion.div>
          )}

          {currentTab === 'format' && (
            <motion.div
              key="format"
              role="tabpanel"
              className="cc-pane cc-pane-format"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="cc-format-group">
                <span className="cc-field-label">{t('customizer.clockFormat')}</span>
                <div
                  className="cc-segmented"
                  role="radiogroup"
                  aria-label={t('customizer.clockFormat')}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={clock24Hour}
                    className={clock24Hour ? 'is-selected' : ''}
                    onClick={() => onChangeClock24Hour?.(true)}
                  >
                    {t('customizer.24h')}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!clock24Hour}
                    className={!clock24Hour ? 'is-selected' : ''}
                    onClick={() => onChangeClock24Hour?.(false)}
                  >
                    {t('customizer.12h')}
                  </button>
                </div>
              </div>

              <span className="cc-divider" aria-hidden="true" />

              <div className="cc-seconds-group">
                <span className="cc-field-label">{t('customizer.showSeconds')}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={clockShowSeconds}
                  aria-label={t('customizer.showSeconds')}
                  className={`cc-apple-switch ${clockShowSeconds ? 'is-on' : ''}`}
                  onClick={onToggleShowSeconds}
                >
                  <span className="cc-apple-switch-thumb" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
