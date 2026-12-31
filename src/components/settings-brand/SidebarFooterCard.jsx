import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { RoboCrownAvatar } from '../settings/SettingsShared';
import { resolveEffectiveOutfit } from '../../wardrobe/holidayCatalog.mjs';
import { isLightTheme, toggleTheme } from '../../theme/themeState.mjs';
import './sidebar-footer-card.css';

const SPRING_TACTILE = { type: 'spring', stiffness: 500, damping: 32, mass: 0.7 };

export default function SidebarFooterCard({
  settings = {},
  langCode = 'tr',
  isActive = false,
  onOpenRobo,
  onToggleTheme,
}) {
  const light = isLightTheme(settings.theme);
  const reduced = useReducedMotion();
  const isTr = langCode === 'tr';
  const themeLabel = light
    ? isTr
      ? 'Koyu temaya geç'
      : 'Switch to Dark Theme'
    : isTr
    ? 'Açık temaya geç'
    : 'Switch to Light Theme';

  const effectiveOutfit = resolveEffectiveOutfit(
    settings.outfit,
    Boolean(settings.seasonalOutfits),
    settings.countryCode || 'AUTO'
  );

  return (
    <div className="sfc-wrap">
      <motion.div
        className={`sfc-card ${isActive ? 'is-active' : ''}`}
        initial={reduced ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.button
          type="button"
          className="sfc-profile-btn"
          whileTap={reduced ? undefined : { scale: 0.98 }}
          transition={SPRING_TACTILE}
          onClick={onOpenRobo}
          title="Bedo"
        >
          <span className="sfc-avatar-tile">
            <RoboCrownAvatar
              outfit={effectiveOutfit}
              size={30}
              eyeHex={settings.eyeColorHex || '#ffffff'}
              bodyColor={settings.bodyColor || 'Night'}
            />
          </span>

          <span className="sfc-meta">
            <span className="sfc-name-row">
              <strong className="sfc-name">Bedo</strong>
              <span className="sfc-online-dot" aria-hidden="true" />
            </span>
          </span>
        </motion.button>

        <motion.button
          type="button"
          className="sfc-theme-btn"
          whileTap={reduced ? undefined : { scale: 0.9 }}
          transition={SPRING_TACTILE}
          onClick={(e) => {
            e.stopPropagation();
            onToggleTheme?.(toggleTheme(settings.theme));
          }}
          title={themeLabel}
          aria-label={themeLabel}
        >
          <span key={light ? 'moon' : 'sun'} className="sfc-theme-icon">
            {light ? <Moon size={14} strokeWidth={2.1} /> : <Sun size={14} strokeWidth={2.1} />}
          </span>
        </motion.button>
      </motion.div>
    </div>
  );
}
