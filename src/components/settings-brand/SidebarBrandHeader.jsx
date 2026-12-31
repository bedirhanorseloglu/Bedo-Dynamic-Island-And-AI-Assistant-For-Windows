import React from 'react';
import { motion } from 'motion/react';
import BedoLogoMark from '../BedoLogoMark';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { formatBrandVersion } from './brandVersionFormat.mjs';
import './sidebar-brand-header.css';

const SPRING_TACTILE = { type: 'spring', stiffness: 500, damping: 32, mass: 0.7 };

export default function SidebarBrandHeader({
  subtitle = 'Ayarlar',
  appVersion = '',
  fallbackVersion = '1.0',
  roboAppearance,
  hasUnreadRelease = false,
  onClickBrand,
  onClickVersion,
  versionTooltip,
}) {
  const resolvedRobo = resolveRoboAppearance(roboAppearance);
  const versionLabel = formatBrandVersion(appVersion, fallbackVersion);

  return (
    <div className="sbh-root" style={resolvedRobo.cssVars}>
      <motion.div
        className="sbh-surface"
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="sbh-identity">
          <motion.button
            type="button"
            className="sbh-avatar-btn"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_TACTILE}
            onClick={onClickBrand}
            aria-label="Bedo"
          >
            <BedoLogoMark size={26} appearance={resolvedRobo} />
          </motion.button>

          <div className="sbh-copy">
            <strong className="sbh-title">Bedo</strong>
            <span className="sbh-subtitle">{subtitle}</span>
          </div>
        </div>

        <motion.button
          type="button"
          className="sbh-version-btn"
          whileTap={{ scale: 0.95 }}
          transition={SPRING_TACTILE}
          onClick={onClickVersion}
          title={versionTooltip}
        >
          {hasUnreadRelease && (
            <motion.span
              className="sbh-update-dot"
              aria-hidden="true"
              animate={{ opacity: [1, 0.45, 1] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
          <span>{versionLabel}</span>
        </motion.button>
      </motion.div>
    </div>
  );
}
