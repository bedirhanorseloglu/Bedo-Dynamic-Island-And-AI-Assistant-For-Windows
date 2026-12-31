import {
  CLOCK_FONT_OPTIONS, TEXT_FONT_OPTIONS, getClockFontOption, getTextFontOption,
} from '../typography.js';

export function previewFonts(textIndex, clockIndex, sample) {
  const options = sample?.kind === 'clock' ? CLOCK_FONT_OPTIONS : TEXT_FONT_OPTIONS;
  const candidate = options[sample?.index];
  return {
    text: sample?.kind === 'text' && candidate ? candidate : getTextFontOption(textIndex),
    clock: sample?.kind === 'clock' && candidate ? candidate : getClockFontOption(clockIndex),
  };
}
