import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileText,
  Music2,
  Plus,
  Settings,
  Timer,
  UploadCloud,
  Video,
} from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import RoboEyes from '../../RoboEyes';
import {
  ALL_APPS_FILTERS,
  ALL_APPS_PER_PAGE,
  BUILT_IN_APP_SPECS,
  filterAppItems,
  formatCalendarBadge,
  paginateAppItems,
} from '../../all-apps/allAppsState.mjs';
import './all-apps.css';

const BUILT_IN_ICON_MAP = {
  music: Music2,
  drop: UploadCloud,
  timer: Timer,
  notes: FileText,
  mirror: Video,
  settings: Settings,
};

const FILTER_LABEL_KEY_MAP = {
  all: 'allApps.filterAll',
  bedo: 'allApps.filterBedo',
  pinned: 'allApps.filterPinned',
};

export default function AllAppsOverlay({
  shortcuts = [],
  activeTab,
  currentMedia,
  timerRunning = false,
  now,
  islandSettings,
  roboMood = 'normal',
  langCode = 'en',
  t,
  onSelectBuiltIn,
  onOpenShortcut,
  onManageApps,
  onClose,
  onDismissMenu,
  onTapSound,
}) {
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [dir, setDir] = useState(1);
  const wheelLockRef = useRef(0);

  const builtInItems = useMemo(
    () =>
      BUILT_IN_APP_SPECS.map((spec) => ({
        ...spec,
        isBuiltIn: true,
        label: spec.fixedLabel || t(spec.labelKey),
      })),
    [t]
  );

  const shortcutItems = useMemo(
    () =>
      (Array.isArray(shortcuts) ? shortcuts : []).map((sc) => ({
        id: `sc-${sc.id}`,
        label: sc.name || '',
        kind: 'shortcut',
        isBuiltIn: false,
        shortcut: sc,
      })),
    [shortcuts]
  );

  const filteredItems = useMemo(
    () => filterAppItems({ builtInItems, shortcutItems, filter }),
    [builtInItems, shortcutItems, filter]
  );

  const { pageItems, safePage, totalPages, hasPrev, hasNext } = useMemo(
    () => paginateAppItems(filteredItems, page, ALL_APPS_PER_PAGE),
    [filteredItems, page]
  );

  const calendarBadge = useMemo(
    () => formatCalendarBadge(now, langCode),
    [now, langCode]
  );

  const goPage = useCallback(
    (nextPage) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
      if (clamped === safePage) return;
      setDir(clamped > safePage ? 1 : -1);
      setPage(clamped);
    },
    [safePage, totalPages]
  );

  const handleFilterChange = useCallback(
    (nextFilter) => {
      if (nextFilter === filter) return;
      onTapSound?.();
      setDir(
        ALL_APPS_FILTERS.indexOf(nextFilter) > ALL_APPS_FILTERS.indexOf(filter)
          ? 1
          : -1
      );
      setFilter(nextFilter);
      setPage(0);
    },
    [filter, onTapSound]
  );

  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
        return;
      }

      if (totalPages > 1) {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          goPage(safePage + 1);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          goPage(safePage - 1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPage, onClose, safePage, totalPages]);

  const handleWheel = useCallback(
    (event) => {
      if (totalPages <= 1) return;
      const absX = Math.abs(event.deltaX);
      const absY = Math.abs(event.deltaY);
      if (absX <= 10 && absY <= 10) return;

      const timestamp = Date.now();
      if (timestamp - wheelLockRef.current < 240) return;
      wheelLockRef.current = timestamp;

      const delta = absX >= absY ? event.deltaX : event.deltaY;
      if (delta > 0 && hasNext) {
        goPage(safePage + 1);
      } else if (delta < 0 && hasPrev) {
        goPage(safePage - 1);
      }
    },
    [goPage, hasNext, hasPrev, safePage, totalPages]
  );

  const isEmptyPinned = filter === 'pinned' && shortcutItems.length === 0;
  const pinnedCount = shortcutItems.length;

  return (
    <div
      className="all-apps-overlay-view"
      onClick={() => onDismissMenu?.()}
    >
      <div className="all-apps-stage-wrap" onWheel={handleWheel}>
        <div className="all-apps-stage">
          {isEmptyPinned ? (
            <motion.div
              key="all-apps-empty-pinned"
              className="all-apps-empty"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="all-apps-empty-icon" aria-hidden="true">
                <Plus size={18} strokeWidth={2} />
              </span>
              <span className="all-apps-empty-title">
                {t('allApps.emptyPinnedTitle')}
              </span>
              <button
                type="button"
                className="all-apps-empty-btn"
                onClick={(event) => {
                  event.stopPropagation();
                  onTapSound?.();
                  onManageApps?.();
                }}
              >
                <Plus size={12} strokeWidth={2.4} />
                <span>{t('allApps.emptyPinnedAction')}</span>
              </button>
            </motion.div>
          ) : (
            <AnimatePresence mode="wait" custom={dir}>
              <motion.div
                key={`${filter}-${safePage}`}
                className="all-apps-grid"
                custom={dir}
                initial={{ opacity: 0, x: dir * 26 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -dir * 26 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {pageItems.map((item) => {
                  const isCurrentTab = Boolean(item.tabId && item.tabId === activeTab);
                  const isLiveMusic = item.id === 'music' && Boolean(currentMedia?.isPlaying);
                  const isLiveFocus = item.id === 'timer' && Boolean(timerRunning);
                  const isLive = isLiveMusic || isLiveFocus;
                  const AppIcon = BUILT_IN_ICON_MAP[item.id];

                  const squircleClasses = [
                    'all-apps-squircle',
                    item.kind === 'bedo' ? 'is-bedo' : '',
                    item.kind === 'calendar' ? 'is-calendar' : '',
                    item.kind === 'shortcut' ? 'is-shortcut-plinth' : 'is-builtin',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`all-apps-cell ${isCurrentTab ? 'is-current-tab' : ''} ${!item.isBuiltIn ? 'is-shortcut' : ''}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onTapSound?.();
                        if (item.isBuiltIn) {
                          onSelectBuiltIn?.(item.id);
                        } else {
                          onOpenShortcut?.(item.shortcut);
                        }
                      }}
                    >
                      <span className="all-apps-squircle-wrap">
                        <span className={squircleClasses}>
                          {item.kind === 'bedo' ? (
                            <span className="all-apps-bedo-stage" aria-hidden="true">
                              <RoboEyes
                                mood={roboMood}
                                size="mini"
                                active={true}
                                trackCursor={false}
                                blinkingEnabled={islandSettings?.blinkingEnabled !== false}
                                outfit={islandSettings?.outfit || 'None'}
                                seasonalOutfits={Boolean(islandSettings?.seasonalOutfits)}
                                countryCode={islandSettings?.countryCode || 'AUTO'}
                              />
                            </span>
                          ) : item.kind === 'calendar' ? (
                            <span className="all-apps-cal-face" aria-hidden="true">
                              <span className="all-apps-cal-head">
                                {calendarBadge.weekday}
                              </span>
                              <span className="all-apps-cal-day">
                                {calendarBadge.day}
                              </span>
                            </span>
                          ) : item.kind === 'shortcut' ? (
                            <span className="all-apps-shortcut-icon">
                              <RealAppIcon sc={item.shortcut} size={26} />
                            </span>
                          ) : AppIcon ? (
                            <AppIcon size={20} strokeWidth={1.85} />
                          ) : null}
                        </span>

                        {isLive && (
                          <span
                            className={`all-apps-live-pip ${isLiveMusic ? 'is-music' : 'is-focus'}`}
                            aria-hidden="true"
                          />
                        )}
                      </span>

                      <span className="all-apps-label">{item.label}</span>
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>

      <div className="all-apps-footer" onClick={(event) => event.stopPropagation()}>
        <div className="all-apps-footer-spacer" aria-hidden="true" />

        <div
          className="all-apps-segmented"
          role="tablist"
          aria-label={t('allApps.title')}
        >
          {ALL_APPS_FILTERS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`all-apps-segmented-btn ${active ? 'is-active' : ''}`}
                onClick={() => handleFilterChange(key)}
              >
                {active && (
                  <motion.span
                    layoutId="all-apps-filter-thumb"
                    className="all-apps-segmented-thumb"
                    transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                    aria-hidden="true"
                  />
                )}
                <span className="all-apps-segmented-text">
                  {t(FILTER_LABEL_KEY_MAP[key])}
                  {key === 'pinned' && pinnedCount > 0 && (
                    <span className="all-apps-filter-count">{pinnedCount}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="all-apps-footer-right">
          {totalPages > 1 && !isEmptyPinned && (
            <div className="all-apps-page-dots">
              {Array.from({ length: totalPages }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={`all-apps-page-dot ${idx === safePage ? 'is-active' : ''}`}
                  aria-label={t('allApps.pageIndicator', { page: idx + 1 })}
                  aria-current={idx === safePage ? 'page' : undefined}
                  onClick={() => {
                    onTapSound?.();
                    goPage(idx);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
