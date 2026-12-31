import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, Scan } from 'lucide-react';

const SPRING_TACTILE = { type: 'spring', stiffness: 520, damping: 32, mass: 0.7 };
const EASE_APPLE = [0.22, 1, 0.36, 1];

export default function ChatHistoryComposer({
  variant = 'docked',
  langCode = 'tr',
  value = '',
  disabled = false,
  error = '',
  availableProviders = [],
  effectiveProviderLabel = 'Gemini',
  onCycleProvider,
  onChange,
  onSend,
  onCaptureScreen,
  inputRef: externalInputRef,
}) {
  const isTr = langCode === 'tr';
  const localRef = useRef(null);
  const textareaRef = externalInputRef || localRef;
  const isReady = Boolean(value.trim()) && !disabled;
  const isHero = variant === 'hero';

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = isHero ? 132 : 120;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(24, nextHeight)}px`;
  }, [value, isHero, textareaRef]);

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      if (isReady) onSend?.();
    }
  };

  return (
    <div className={`ch-composer-wrap ${isHero ? 'is-hero' : 'is-docked'}`}>
      <div className={`ch-composer ${isHero ? 'is-hero' : 'is-docked'} ${disabled ? 'is-busy' : ''}`}>
        <div className="ch-composer-row">
          <motion.button
            type="button"
            className="ch-composer-tool-btn"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TACTILE}
            onClick={onCaptureScreen}
            title={isTr ? 'Ekrandan bölge seçip Bedo’ya sor' : 'Capture a screen region for Bedo'}
            aria-label={isTr ? 'Ekran yakala' : 'Capture screen'}
          >
            <Scan size={15} strokeWidth={1.9} />
          </motion.button>

          <textarea
            ref={textareaRef}
            rows={1}
            className="ch-composer-input"
            placeholder={
              disabled
                ? (isTr ? 'Bedo yanıtlıyor...' : 'Bedo is replying...')
                : (isTr ? 'Bedo’ya yaz...' : 'Message Bedo...')
            }
            value={value}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={handleKeyDown}
          />

          <div className="ch-composer-right">
            {availableProviders.length > 1 && (
              <motion.button
                type="button"
                className="ch-provider-pill"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TACTILE}
                onClick={onCycleProvider}
                title={isTr ? 'Yapay zeka modelini değiştir' : 'Switch AI provider'}
              >
                <span className="ch-provider-dot" aria-hidden="true" />
                <span>{effectiveProviderLabel}</span>
              </motion.button>
            )}

            <motion.button
              type="button"
              className={`ch-send-btn ${isReady ? 'is-ready' : ''}`}
              disabled={!isReady}
              whileHover={isReady ? { scale: 1.06 } : undefined}
              whileTap={isReady ? { scale: 0.92 } : undefined}
              transition={SPRING_TACTILE}
              onClick={onSend}
              aria-label={isTr ? 'Gönder' : 'Send'}
            >
              <ArrowUp size={15} strokeWidth={2.4} />
            </motion.button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            key="composer-error"
            className="ch-composer-error"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_APPLE }}
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
