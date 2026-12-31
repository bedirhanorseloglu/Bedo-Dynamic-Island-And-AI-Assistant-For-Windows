import React, { useRef } from 'react';
import { restrictionActionKey } from '../../modes/modePresentation.mjs';
import {
  BellOff,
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

  const targetsPreview = formatFocusGuardTargetsPreview(
    focusGuardApps,
    focusGuardCustom,
    3
  );
  const restriction = restrictionActionKey(
    settingsDnd, settingsNotificationsOff, settingsFocusGuardEnabled
  );
  const selected = MODE_DEFINITIONS.indexOf(currentMode);

  const navigate = (event, index) => {
    const count = MODE_DEFINITIONS.length;
    const next = {
      ArrowDown: (index + 1) % count,
      ArrowUp: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index + count - 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    tabRefs.current[next]?.focus();
    onSelectMode?.(MODE_DEFINITIONS[next].id);
  };

  return (
    <div className="modes-view" style={{ '--accent': currentMode.color }}>
      <div className="modes-track" role="tablist" aria-label={t('dock.modesAria')}
        style={{ '--selected': selected, '--count': MODE_DEFINITIONS.length }}>
        {MODE_DEFINITIONS.map((mode, index) => {
          const Icon = getModeIconComponent(mode.icon);
          return (
            <button
              key={mode.id}
              ref={(el) => { tabRefs.current[index] = el; }}
              type="button"
              role="tab"
              aria-selected={selected === index}
              tabIndex={selected === index ? 0 : -1}
              data-mode={mode.id}
              onClick={() => onSelectMode?.(mode.id)}
              onKeyDown={(event) => navigate(event, index)}
            >
              <Icon size={17} />
              {t(mode.labelKey)}
            </button>
          );
        })}
      </div>
      <div key={currentMode.id} className="modes-panel" role="tabpanel"
        aria-label={t(currentMode.labelKey)}>
        {currentMode.id === 'normal' ? (
          <div className="modes-daylight">
            <div className="modes-landscape" aria-hidden="true">
              <svg viewBox="0 0 600 150" preserveAspectRatio="none">
              <path fill="var(--far)" d="M0 116 Q98 88 206 101 T384 87 Q422 73 451 77 C511 86 535 48 600 56 V150 H0Z" />
              <path fill="var(--mid)" d="M0 91 C154 88 197 142 338 96 S456 126 600 74 V150 H0Z" />
              <path fill="var(--near)" d="M0 100 C93 98 155 146 316 119 S440 137 600 88 V150 H0Z" />
              </svg>
            </div>
            <strong>{t('modes.normalTitle')}</strong>
            {restriction && onClearRestrictions ? (
              <button type="button" onClick={onClearRestrictions}>
                {t(restriction)} <ChevronRight size={13} />
              </button>
            ) : <span>{t('modes.normalSub')}</span>}
          </div>
        ) : currentMode.rules.map((ruleKey) => {
          const meta = MODE_RULE_META[ruleKey];
          const Icon = RULE_ICON_MAP[meta.icon] || Shield;
          const checked = Boolean(currentRules[ruleKey]);
          const subtitle = ruleKey === 'focusGuard' && targetsPreview
            ? targetsPreview : t(meta.subKey, { minutes: focusMinutes || 25 });

          return (
            <div key={ruleKey} className="modes-rule">
              <button type="button" role="switch" aria-checked={checked}
                aria-label={t(meta.labelKey)}
                onClick={() => onToggleRule?.(currentMode.id, ruleKey)}>
                <span className="modes-symbol"><Icon size={15} /></span>
                <span className="modes-copy">
                  <strong>{t(meta.labelKey)}</strong>
                  <span title={subtitle}>{subtitle}</span>
                </span>
                <span className="modes-toggle" aria-hidden="true" />
              </button>
              {meta.settingsTab === 'focusguard' && onOpenFocusGuardSettings && (
                <button type="button" className="modes-edit" onClick={onOpenFocusGuardSettings}>
                  {t('modes.editTargets')}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
