import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

/**
 * Subtle orbital halo rendered around Bedo's orb while initialising.
 * Scales seamlessly between centered (88px) and compact top (44px) modes.
 */
export function BedoWakeHalo({ active = false, isTop = false, isRetrying = false, documentVisible = true }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.span
          key="bedo-wake-halo"
          className={`bedo-wake-halo ${isTop ? 'is-top' : 'is-centered'} ${isRetrying ? 'is-retrying' : ''} ${documentVisible ? '' : 'is-paused'}`}
          initial={{ opacity: 0, scale: 0.84 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.12 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden="true"
        >
          <span className="bedo-wake-halo-glow" />
          <span className="bedo-wake-halo-ring" />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/**
 * Live stage status row shown during Bedo initialisation.
 * Centered mode: shimmer stage label + 3-step micro progress dots.
 * Top mode (when user focuses composer early): compact spinner + shimmer label.
 */
export function BedoInitStageStatus({ stageInfo, isTop = false, documentVisible = true }) {
  if (!stageInfo) return null;
  const { stage, stepIndex, totalSteps, isRetrying, label } = stageInfo;

  return (
    <div
      className={`bedo-wake-status ${isTop ? 'is-top' : 'is-centered'} ${isRetrying ? 'is-retrying' : ''} ${documentVisible ? '' : 'is-paused'}`}
      role="status"
      aria-live="polite"
    >
      <div className="bedo-wake-label-row">
        {isTop && <span className="bedo-wake-mini-spinner" aria-hidden="true" />}
        <AnimatePresence mode="wait">
          <motion.span
            key={`${stage}-${label}`}
            className="bedo-wake-shimmer"
            initial={{ opacity: 0, y: 4, filter: 'blur(3px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -4, filter: 'blur(3px)' }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {label}
          </motion.span>
        </AnimatePresence>
      </div>

      {!isTop && (
        <div className="bedo-wake-steps" aria-hidden="true">
          {Array.from({ length: totalSteps }).map((_, idx) => {
            const stateClass = idx < stepIndex
              ? 'is-done'
              : idx === stepIndex
                ? 'is-current'
                : 'is-pending';
            return <span key={idx} className={`bedo-wake-step-dot ${stateClass}`} />;
          })}
        </div>
      )}
    </div>
  );
}
