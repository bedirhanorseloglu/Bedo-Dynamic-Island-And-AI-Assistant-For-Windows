import React, { useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellOff,
  Check,
  ChevronRight,
  EyeOff,
  MicOff,
  Pause,
  Shield,
  Timer,
} from 'lucide-react';
import {
  FocusModeIcon,
  GameModeIcon,
  MeetingModeIcon,
  NormalModeIcon,
} from './ModeIcons.jsx';
import {
  DEFAULT_RULES_BY_MODE,
  MODE_DEFINITIONS,
  MODE_RULE_META,
  formatFocusGuardTargetsPreview,
  getModeDefinition,
  getModeRuleSummary,
} from '../../modes/modesState.mjs';
import './modes.css';

const MODE_ICON_MAP = {
  sun: NormalModeIcon,
  target: FocusModeIcon,
  video: MeetingModeIcon,
  gamepad: GameModeIcon,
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
  return MODE_ICON_MAP[iconKey] || NormalModeIcon;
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
  settingsFocusGuardEnabled = false,
  onClearRestrictions,
  t,
}) {
  const tabRefs = useRef([]);
  const currentMode = getModeDefinition(activeMode);
  const currentRules =
    (rulesByMode && rulesByMode[currentMode.id]) ||
    DEFAULT_RULES_BY_MODE[currentMode.id] ||
    {};
  const currentSummary = getModeRuleSummary(currentMode.id, rulesByMode);

  const targetsPreview = formatFocusGuardTargetsPreview(
    focusGuardApps,
    focusGuardCustom,
    3
  );
  const hasSettingsRestriction = Boolean(
    (settingsDnd || settingsNotificationsOff || settingsFocusGuardEnabled) &&
      onClearRestrictions
  );
  const restrictionLabelKey = settingsDnd
    ? 'modes.clearDnd'
    : settingsNotificationsOff
      ? 'modes.clearMutedNotifs'
      : 'modes.clearFocusGuard';

  const handleTileKeyDown = (event, index) => {
    const count = MODE_DEFINITIONS.length;
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'ArrowDown') nextIndex = (index + 2) % count;
    else if (event.key === 'ArrowUp') nextIndex = (index - 2 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex === null) return;
    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    onSelectMode?.(MODE_DEFINITIONS[nextIndex].id);
  };

  return (
    <div
      className="modes-view"
      style={{ '--active-mode-color': currentMode.color }}
    >
      <div
        className="modes-bento-grid"
        role="tablist"
        aria-label={t('dock.modesAria')}
      >
        {MODE_DEFINITIONS.map((mode, index) => {
          const Icon = getModeIconComponent(mode.icon);
          const isActive = currentMode.id === mode.id;
          const summary = getModeRuleSummary(mode.id, rulesByMode);
          const tileStatus = isActive
            ? t('modes.statusActive')
            : mode.id === 'normal'
              ? t('modes.summaryNormal')
              : summary.enabled > 0
                ? t('modes.tileCount', { count: summary.enabled })
                : t('modes.tileOff');

          return (
            <button
              key={mode.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              data-mode={mode.id}
              className={`modes-bento-tile ${isActive ? 'is-active' : ''}`}
              style={{ '--mode-color': mode.color }}
              onClick={() => onSelectMode?.(mode.id)}
              onKeyDown={(event) => handleTileKeyDown(event, index)}
            >
              {isActive && (
                <motion.span
                  layoutId="modes-active-tile-surface"
                  className="modes-tile-active-bg"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                />
              )}
              <span className="modes-tile-inner">
                <span className="modes-tile-top">
                  <span className="modes-tile-badge" aria-hidden="true">
                    <Icon size={14} strokeWidth={isActive ? 2.1 : 1.85} />
                  </span>
                  <span className="modes-tile-meta">
                    {mode.id !== 'normal' && (
                      <span className="modes-tile-ratio">
                        {summary.enabled}/{summary.total}
                      </span>
                    )}
                    {isActive && (
                      <span className="modes-tile-dot" aria-hidden="true" />
                    )}
                  </span>
                </span>
                <span className="modes-tile-copy">
                  <strong>{t(mode.labelKey)}</strong>
                  <span>{tileStatus}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="modes-stage">
        <AnimatePresence mode="wait" initial={false}>
          {currentMode.id === 'normal' ? (
            <motion.div
              key="normal"
              className="modes-calm-stage"
              role="tabpanel"
              aria-label={t('mode.normal')}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="modes-calm-hero">
                <div className="modes-equilibrium-emblem" aria-hidden="true">
                  <span className="modes-ring modes-ring-outer" />
                  <span className="modes-ring modes-ring-inner" />
                  <NormalModeIcon size={17} strokeWidth={1.9} />
                </div>
                <div className="modes-calm-copy">
                  <span className="modes-calm-kicker">
                    {t('modes.normalKicker')}
                  </span>
                  <strong className="modes-calm-title">
                    {t('modes.normalTitle')}
                  </strong>
                  <span className="modes-calm-sub">{t('modes.normalSub')}</span>
                </div>
              </div>

              <div className="modes-baseline-row">
                {hasSettingsRestriction ? (
                  <button
                    type="button"
                    className="modes-calm-alert-btn"
                    onClick={onClearRestrictions}
                  >
                    <span className="modes-alert-dot" aria-hidden="true" />
                    <span className="modes-alert-label">
                      {t(restrictionLabelKey)}
                    </span>
                    <ChevronRight
                      size={13}
                      strokeWidth={2.2}
                      className="modes-alert-chevron"
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <div className="modes-baseline-grid">
                    <div className="modes-baseline-pill">
                      <span className="modes-pill-dot" aria-hidden="true" />
                      <div className="modes-pill-copy">
                        <span>{t('modes.baselineNotifs')}</span>
                        <strong>{t('modes.baselineOpen')}</strong>
                      </div>
                    </div>

                    <div className="modes-baseline-pill">
                      <Check
                        size={13}
                        strokeWidth={2.4}
                        className="modes-pill-check"
                        aria-hidden="true"
                      />
                      <div className="modes-pill-copy">
                        <span>{t('modes.baselineRestrictions')}</span>
                        <strong>{t('modes.baselineNone')}</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={currentMode.id}
              className="modes-inspector"
              role="tabpanel"
              aria-label={t(currentMode.labelKey)}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="modes-inspector-head">
                <div className="modes-inspector-title-group">
                  <strong>{t(currentMode.labelKey)}</strong>
                  <span className="modes-head-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className="modes-head-summary">
                    {currentSummary.enabled > 0
                      ? t('modes.summaryCount', {
                          count: currentSummary.enabled,
                        })
                      : t('modes.summaryNone')}
                  </span>
                </div>
                <div className="modes-rule-pips" aria-hidden="true">
                  {currentMode.rules.map((ruleKey) => (
                    <span
                      key={ruleKey}
                      className={currentRules[ruleKey] ? 'is-on' : ''}
                    />
                  ))}
                </div>
              </div>

              <div className="modes-rules-stack">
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
                      onClick={() => onToggleRule?.(currentMode.id, ruleKey)}
                    >
                      <div className="modes-rule-left">
                        <span className="modes-rule-icon" aria-hidden="true">
                          <RuleIcon size={13} strokeWidth={2} />
                        </span>
                        <div className="modes-rule-copy">
                          <strong>{t(meta.labelKey)}</strong>
                          <div className="modes-rule-subline">
                            <span className="modes-rule-sub">{subText}</span>
                            {meta.settingsTab === 'focusguard' &&
                              onOpenFocusGuardSettings && (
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
                        onClick={(event) => {
                          event.stopPropagation();
                          onToggleRule?.(currentMode.id, ruleKey);
                        }}
                      >
                        <motion.span
                          className="modes-switch-thumb"
                          layout
                          transition={{
                            type: 'spring',
                            stiffness: 560,
                            damping: 34,
                          }}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
