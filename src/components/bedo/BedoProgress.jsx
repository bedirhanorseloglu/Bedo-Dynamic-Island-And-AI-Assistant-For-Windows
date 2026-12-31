import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export default function BedoProgress({ children, stage, active = true }) {
  const reduced = useReducedMotion();
  return (
    <span className="bedo-progress" role="status" data-motion={active && !reduced}
      data-retry={stage?.isRetrying}>
      <span className="bedo-progress-marks" aria-hidden="true">
        {Array.from({ length: stage?.totalSteps || 3 }, (_, index) => (
          <i key={index} data-step={!stage ? 'busy' : index === stage.stepIndex
            ? 'current' : index < stage.stepIndex ? 'done' : 'next'}
            style={{ animationDelay: index * 140 + 'ms' }} />
        ))}
      </span>
      <motion.span key={stage?.stage || children}
        initial={reduced || !active ? false : { opacity: 0, y: 2 }}
        animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
        {children}
      </motion.span>
    </span>
  );
}
