import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellOff,
  EyeOff,
  Gamepad2,
  MicOff,
  Pause,
  Shield,
  Sun,
  Target,
  Timer,
  Video,
} from 'lucide-react';
import {
  DEFAULT_RULES_BY_MODE,
  MODE_DEFINITIONS,
  MODE_RULE_META,
  formatFocusGuardTargetsPreview,
  getModeDefinition,
} from '../../modes/modesState.mjs';
import './modes.css';

const MODE_ICON_MAP = {
  sun: Sun,
  target: Target,
  video: Video,
  gamepad: Gamepad2,
};

const RULE_ICON_MAP = {
  shield: Shield,
  bellOff: BellOff,
  timer: Timer,
  eyeOff: EyeOff,
  pause: Pause,
  micOff: MicOff,
};

export function getModeIconComponent(iconKey) {
  return MODE_ICON_MAP[iconKey] || Sun;
}

export default function ModesTabView({
  activeMode,
  rulesByMode,
  onSelectMode,
  onToggleRule,
  onOpenFocusGuardSettings,
  focusGuardApps,
  focusGuardCustom,
  focusMinutes,
  settingsDnd,
  settingsNotificationsOff,
  onClearRestrictions,
  t,
}) {
  const currentMode = getModeDefinition(activeMode);
  const currentRules =
    (rulesByMode && rulesByMode[currentMode.id]) ||
    DEFAULT_RULES_BY_MODE[currentMode.id] ||
    {};

  const targetsPreview = formatFocusGuardTargetsPreview(
    focusGuardApps,
    focusGuardCustom,
    3
  );

  return (
    <div
      className="modes-view"
      style={{ '--active-mode-color': currentMode.color }}
    >
      <div className="modes-segment-rail" role="tablist" aria-label={t('dock.modesAria')}>
        {MODE_DEFINITIONS.map((mode) => {
          const Icon = getModeIconComponent(mode.icon);
          const isActive = currentMode.id === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`modes-segment-btn ${isActive ? 'is-active' : ''}`}
              style={{ '--mode-color': mode.color }}
              onClick={() => onSelectMode?.(mode.id)}
            >
              {isActive && (
                <motion.span
                  layoutId="modes-segment-indicator"
                  className="modes-segment-indicator"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                />
              )}
              <span className="modes-segment-content">
                <Icon size={14} strokeWidth={isActive ? 2.2 : 1.9} />
                <span>{t(mode.labelKey)}</span>
                {isActive && mode.id !== 'normal' && (
                  <span className="modes-segment-dot" aria-hidden="true" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="modes-stage-body">
        <AnimatePresence mode="wait" initial={false}>
          {currentMode.id === 'normal' ? (
            <motion.div
              key="normal"
              className="modes-normal-state"
              role="tabpanel"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="modes-normal-orb" aria-hidden="true">
                <Sun size={18} strokeWidth={2} />
              </span>
              <strong className="modes-normal-title">{t('modes.normalTitle')}</strong>
              <span className="modes-normal-sub">{t('modes.normalSub')}</span>
              {(settingsDnd || settingsNotificationsOff) && onClearRestrictions && (
                <button
                  type="button"
                  className="modes-normal-clear-btn"
                  onClick={onClearRestrictions}
                >
                  {t(settingsDnd ? 'modes.clearDnd' : 'modes.clearMutedNotifs')}
                </button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key={currentMode.id}
              className="modes-rule-list"
              role="tabpanel"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            >
              {currentMode.rules.map((ruleKey) => {
                const meta = MODE_RULE_META[ruleKey];
                if (!meta) return null;
                const RuleIcon = RULE_ICON_MAP[meta.icon] || Shield;
                const checked = Boolean(currentRules[ruleKey]);
                const subText =
                  ruleKey === 'focusGuard'
                    ? targetsPreview || t(meta.subKey)
                    : t(meta.subKey, { minutes: focusMinutes || 25 });

                return (
                  <div
                    key={`${currentMode.id}-${ruleKey}`}
                    className={`modes-rule-row ${checked ? 'is-on' : ''}`}
                  >
                    <div className="modes-rule-left">
                      <span className="modes-rule-icon" aria-hidden="true">
                        <RuleIcon size={14} strokeWidth={2} />
                      </span>
                      <div className="modes-rule-copy">
                        <strong>{t(meta.labelKey)}</strong>
                        <div className="modes-rule-subline">
                          <span className="modes-rule-sub">{subText}</span>
                          {meta.settingsTab === 'focusguard' && onOpenFocusGuardSettings && (
                            <button
                              type="button"
                              className="modes-inline-edit-btn"
                              onClick={(event) => {
                                event.stopPropagation();
                                onOpenFocusGuardSettings();
                              }}
                            >
                              {t('modes.editTargets')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={t(meta.labelKey)}
                      className={`modes-switch ${checked ? 'on' : 'off'}`}
                      onClick={() => onToggleRule?.(currentMode.id, ruleKey)}
                    >
                      <motion.span
                        className="modes-switch-thumb"
                        layout
                        transition={{ type: 'spring', stiffness: 560, damping: 34 }}
                      />
                    </button>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
