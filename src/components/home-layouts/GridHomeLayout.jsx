import React, { useMemo } from 'react';
import { Calendar, ChevronRight, FileText, Music2, Pause, Play } from 'lucide-react';
import RoboEyes from '../../RoboEyes';
import {
  formatClockTimer,
  resolveBedoStatusLabel,
  resolveSmartGridCard,
} from '../../home-layouts/homeLayoutState.mjs';
import { formatCalendarDate } from '../../calendar/calendarDateFormat.mjs';
import './home-layouts.css';

export default function GridHomeLayout({
  now,
  currentMedia,
  timerSeconds,
  timerRunning,
  focusMinutes,
  agendaItems,
  notesList,
  bedoStatus,
  bedoMicLevel,
  roboMood,
  roboReaction,
  islandSettings,
  documentVisible,
  islandMode,
  langCode,
  t,
  onOpenMusic,
  onTogglePlayPause,
  onOpenTimer,
  onToggleTimer,
  onOpenBedo,
  onOpenAgenda,
  onOpenNotes,
}) {
  const smartCard = useMemo(
    () => resolveSmartGridCard({ agendaItems, notesList, now }),
    [agendaItems, notesList, now]
  );

  const totalFocusSeconds = Math.max(60, (Number(focusMinutes) || 25) * 60);
  const focusProgress = Math.max(0, Math.min(1, 1 - (Number(timerSeconds) || 0) / totalFocusSeconds));
  const ringRadius = 15.5;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - focusProgress);

  const bedoLabel = resolveBedoStatusLabel(bedoStatus, islandSettings, langCode);

  const handleFourthCardClick = () => {
    if (smartCard.kind === 'note') {
      onOpenNotes?.();
    } else {
      onOpenAgenda?.();
    }
  };

  return (
    <div className="home-grid-layout">
      {/* 1. Media Widget */}
      <div
        className="bento-widget"
        onClick={onOpenMusic}
        title={t('home.openMusicView')}
      >
        {currentMedia?.thumbnail && (
          <div
            className="bento-widget-bg-art"
            style={{ backgroundImage: `url(${currentMedia.thumbnail})` }}
          />
        )}
        {currentMedia?.thumbnail ? (
          <img src={currentMedia.thumbnail} alt="" className="bento-media-cover" />
        ) : (
          <div className="bento-media-cover is-empty">
            <Music2 size={17} strokeWidth={1.9} />
          </div>
        )}
        <div className="bento-widget-inner">
          <span className="bento-kicker">{t('dock.music')}</span>
          <strong className="bento-title">
            {currentMedia?.hasSession ? currentMedia.title : t('carousel.ready')}
          </strong>
          <span className="bento-sub">
            {currentMedia?.hasSession
              ? (currentMedia.artist || t('dock.music'))
              : t('music.playPrompt')}
          </span>
        </div>
        <button
          type="button"
          className="bento-action-btn"
          onClick={onTogglePlayPause}
          aria-label="Play or Pause"
        >
          {currentMedia?.isPlaying ? (
            <Pause size={12} fill="currentColor" strokeWidth={2.2} />
          ) : (
            <Play size={12} fill="currentColor" strokeWidth={2.2} style={{ marginLeft: 1 }} />
          )}
        </button>
      </div>

      {/* 2. Focus Widget */}
      <div
        className="bento-widget"
        onClick={onOpenTimer}
        title={t('home.openFocusTimer')}
      >
        <div className="bento-widget-inner">
          <span className="bento-kicker">{t('carousel.focus')}</span>
          <strong className="bento-big-num">{formatClockTimer(timerSeconds)}</strong>
          <span className="bento-sub">
            {timerRunning ? t('home.focusRunning') : t('home.focusReady')}
          </span>
        </div>
        <div className="bento-focus-ring-wrap">
          <svg className="bento-focus-ring-svg" viewBox="0 0 38 38" aria-hidden="true">
            <circle
              cx="19"
              cy="19"
              r={ringRadius}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="2.6"
            />
            <circle
              cx="19"
              cy="19"
              r={ringRadius}
              fill="none"
              stroke={timerRunning ? '#fbbf24' : 'rgba(255,255,255,0.45)'}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringDashOffset}
            />
          </svg>
          <button
            type="button"
            className="bento-focus-ring-btn"
            onClick={(e) => {
              e.stopPropagation();
              onToggleTimer?.();
            }}
            aria-label={t('home.startOrPauseFocus')}
          >
            {timerRunning ? (
              <Pause size={11} fill="currentColor" strokeWidth={2.2} />
            ) : (
              <Play size={11} fill="currentColor" strokeWidth={2.2} style={{ marginLeft: 1 }} />
            )}
          </button>
        </div>
      </div>

      {/* 3. Bedo Widget (Personalized RoboEyes) */}
      <div
        className="bento-widget"
        onClick={onOpenBedo}
        title="Bedo"
      >
        <div className="bento-bedo-orb" aria-hidden="true">
          <RoboEyes
            mood={bedoStatus?.paused ? 'sleepy' : roboMood}
            reaction={roboReaction}
            micLevel={bedoMicLevel}
            showMouth={true}
            size="mini"
            trackCursor={false}
            blinkingEnabled={islandSettings?.blinkingEnabled !== false}
            outfit={islandSettings?.outfit || 'None'}
            seasonalOutfits={Boolean(islandSettings?.seasonalOutfits)}
            active={documentVisible && islandMode === 'expanded'}
          />
        </div>
        <div className="bento-widget-inner">
          <span className="bento-kicker">{t('carousel.robo')}</span>
          <strong className="bento-title">Bedo</strong>
          <span className="bento-sub">{bedoLabel}</span>
        </div>
        <ChevronRight size={14} className="bento-widget-chevron" aria-hidden="true" />
      </div>

      {/* 4. Smart Agenda / Note Widget */}
      <div
        className="bento-widget"
        onClick={handleFourthCardClick}
        title={smartCard.kind === 'note' ? t('carousel.note') : t('carousel.agenda')}
      >
        <div className="bento-widget-inner">
          <span className="bento-kicker">
            {smartCard.kind === 'note' ? (
              <>
                <span className="bento-note-dot" style={{ background: smartCard.color }} />
                {t('carousel.note')}
              </>
            ) : (
              t('carousel.agenda')
            )}
          </span>
          <strong className="bento-title">
            {smartCard.kind === 'agenda-empty'
              ? t('carousel.nothingPlanned')
              : smartCard.title}
          </strong>
          <span className="bento-sub">
            {smartCard.kind === 'agenda'
              ? (smartCard.isToday
                ? `${langCode === 'tr' ? 'Bugün' : 'Today'} · ${smartCard.subtitle}`
                : (() => {
                  const formattedDate = formatCalendarDate(
                    smartCard.event?._dateKey || smartCard.event?.date,
                    { lang: langCode, now }
                  );
                  const eventTime = String(smartCard.event?.time || '').trim();
                  return eventTime ? `${formattedDate} · ${eventTime}` : formattedDate;
                })())
              : smartCard.kind === 'note'
                ? (langCode === 'tr' ? 'Son not' : 'Latest note')
                : (langCode === 'tr' ? 'Takvimi aç' : 'Open agenda')}
          </span>
        </div>
        {smartCard.kind === 'note' ? (
          <FileText size={16} className="bento-widget-chevron" aria-hidden="true" />
        ) : (
          <Calendar size={16} className="bento-widget-chevron" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
