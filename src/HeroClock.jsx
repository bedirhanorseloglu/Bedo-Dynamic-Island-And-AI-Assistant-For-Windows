import React from 'react';
import { CLOCK_FONT_FAMILIES, getClockFontOption } from './typography';
import {
  computeHeroClockFontSizePx,
  DEFAULT_CLOCK_SIZE_PERCENT,
  legacyScaleToPercent,
  normalizeClockSizePercent,
} from './components/clock/clockScale.mjs';
import {
  buildClockRenderTokens,
  shouldUseProportionalClockGroups,
} from './components/clock/heroClockLayout.mjs';
import { useI18n } from './i18n';
import './components/clock/hero-clock.css';
import { useClockTick } from './components/clock/useClockTick';
export { CLOCK_FONT_FAMILIES };

export default function HeroClock({
  timeStr = '04:24',
  suffix = '',
  fontIndex = 1,
  color = '#ffffff',
  sizePercent,
  scale,
  onClick,
  size = 'hero',
  dimPrefixCount = 0,
  colonMuted = false,
  animateDigits = false,
  animateClockChanges = false,
}) {
  const { t } = useI18n();
  const chars = timeStr.split('');
  const font = getClockFontOption(fontIndex);
  const isDottedMono = Boolean(font.isMono);
  const scaleAdjust = font.scaleAdjust || 1;
  const resolvedPercent =
    sizePercent !== undefined
      ? normalizeClockSizePercent(sizePercent, DEFAULT_CLOCK_SIZE_PERCENT)
      : scale !== undefined
        ? legacyScaleToPercent(scale, DEFAULT_CLOCK_SIZE_PERCENT)
        : DEFAULT_CLOCK_SIZE_PERCENT;
  const heroFontSizePx = computeHeroClockFontSizePx({
    sizePercent: resolvedPercent,
    fontScaleAdjust: scaleAdjust,
    charCount: chars.length,
    hasSuffix: Boolean(suffix),
  });
  const useProportionalGroups = shouldUseProportionalClockGroups({
    size,
    animateDigits,
    dimPrefixCount,
    timeStr,
  });
  const tokens = buildClockRenderTokens(timeStr, { useProportionalGroups });
  const clockRef = useClockTick(animateClockChanges ? timeStr : null, useProportionalGroups);

  return (
    <div
      ref={clockRef}
      className={`hero-clock ${size === 'focus' ? 'focus-size' : ''} ${
        isDottedMono ? 'dotted-mono' : ''
      } ${useProportionalGroups ? 'is-proportional' : ''}`.trim()}
      data-clock-font={font.id}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      } : undefined}
      aria-label={onClick ? t('clock.ariaLabel', { time: timeStr, suffix: suffix ? ` ${suffix}` : '' }) : undefined}
      title={onClick ? t('clock.title') : undefined}
      style={{
        fontFamily: font.family,
        color,
        '--clock-glass-color': color,
        '--clock-weight': font.weight || 600,
        '--clock-digit-gap': font.digitGap || '-0.035em',
        '--clock-colon-gap': font.colonGap || '0.055em',
        '--colon-dot-w': font.colonDots.width,
        '--colon-dot-h': font.colonDots.height,
        '--colon-dot-gap': font.colonDots.gap,
        '--colon-dot-radius': font.colonDots.radius,
        '--clock-colon-offset-y': font.colonOffsetY || '0em',
        '--clock-scale-adjust': scaleAdjust,
        '--clock-base-size': `${heroFontSizePx}px`,
      }}
    >
      {tokens.map((token) => {
        if (token.type === 'colon') {
          const isDim = token.index < dimPrefixCount;
          return (
            <span
              key={`colon-${token.index}`}
              className={`hero-clock-colon ${colonMuted ? 'is-muted' : ''} ${isDim ? 'is-dim' : ''}`.trim()}
            >
              <i />
              <i />
            </span>
          );
        }
        if (token.type === 'group') {
          return (
            <span
              key={`group-${token.startIndex}`}
              className="hero-clock-digit hero-clock-group"
            >
              {token.value}
            </span>
          );
        }
        const isDim = token.index < dimPrefixCount;
        return (
          <span
            key={animateDigits ? `${token.index}-${token.value}` : token.index}
            className={`hero-clock-digit ${token.value === '0' && isDottedMono ? 'is-zero' : ''} ${isDim ? 'is-dim' : ''} ${animateDigits ? 'is-tick-in' : ''}`.trim()}
          >
            {token.value}
          </span>
        );
      })}
      {suffix && <span className="hero-clock-suffix">{suffix}</span>}
    </div>
  );
}
