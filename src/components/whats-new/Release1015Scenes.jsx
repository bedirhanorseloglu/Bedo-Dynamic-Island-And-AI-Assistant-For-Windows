import React, { useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar, MessageCircle, Mail } from 'lucide-react';
import MusicTabView from '../MusicTabView.jsx';
import ControlCenterMenuPopover from '../control-menu/ControlCenterMenuPopover.jsx';
import HeroClock from '../../HeroClock';
import ClockCustomizerPanel from '../clock/ClockCustomizerPanel.jsx';
import AllAppsOverlay from '../all-apps/AllAppsOverlay.jsx';
import NotesCanvasView from '../notes/NotesCanvasView.jsx';
import NotifToastContent from '../NotifToastContent.jsx';
import NotifDepthStack from '../notifications/NotifDepthStack.jsx';
import PeekCard from '../peek/PeekCard.jsx';
import FocusCompactBar from '../focus/FocusCompactBar.jsx';
import FocusTabView from '../focus/FocusTabView.jsx';
import { createTranslator } from '../../i18n';
import {
  DEMO_COVER_AURORA,
  DEMO_COVER_SUNSET,
  RealExpandedIsland,
  RealIslandShowcaseHost,
  ShowcaseCursor,
} from './RealIslandShowcaseHost.jsx';

const NOOP = () => {};

/**
 * 1:1 Real-App Scene: Live Synchronized Lyrics & Instant Browser Tab Jump
 * Mounts the actual production `MusicTabView` inside the real `.notch-morph-shell`.
 */
export function LiveLyricsTabJumpScene({ step, bodyColor, eyeColorHex,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);

  const lyrics = [
    { time: 12, text: 'Midnight city lights drift slow' },
    { time: 28, text: 'Shadows dancing on the glass' },
    { time: 44, text: 'Every beat pulls back the night' },
    { time: 60, text: 'Quiet glow above the screen' },
  ];

  const isSecondTrack = step === 3;
  const currentLine = lyrics[step % lyrics.length];
  const nextLine = lyrics[(step + 1) % lyrics.length];

  const currentMedia = useMemo(
    () => ({
      hasSession: true,
      isPlaying: true,
      title: isSecondTrack ? 'Velvet Horizon' : 'Midnight Echo',
      artist: isSecondTrack ? 'Solstice' : 'Kairo',
      album: isSecondTrack ? 'Afterglow' : 'Night Drive',
      appName: 'YouTube',
      sourceAppId: 'chrome.exe',
      thumbnail: isSecondTrack ? DEMO_COVER_SUNSET : DEMO_COVER_AURORA,
      duration: 214,
      position: 54 + step * 16,
      positionUpdatedAt: Date.now(),
      lyrics,
    }),
    [isSecondTrack, step]
  );

  // Cursor glides onto cover art on step 2 to demonstrate 1-tap tab jump
  const cursorPos =
    step === 2 ? { x: 86, y: 126, clicking: true } : { x: 310, y: 158, clicking: false };

  return (
    <RealIslandShowcaseHost
      designWidth={650}
      designHeight={296}
      ambientRgb={isSecondTrack ? '219, 39, 119' : '129, 140, 248'}
      langCode={langCode}
    >
      <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
        activeTab="music"
        hasCoverColor={true}
        musicAccentRgb={isSecondTrack ? '219, 39, 119' : '129, 140, 248'}
        musicAccentHex={isSecondTrack ? '#db2777' : '#818cf8'}
        roboMood="happy"
        outfit={outfit}
        seasonalOutfits={seasonalOutfits}
        langCode={langCode}
      >
        <MusicTabView
          currentMedia={currentMedia}
          active={true}
          hasSyncedLyrics={true}
          hasAvailableLyrics={true}
          lyricsEnabled={true}
          onToggleLyrics={NOOP}
          activeLyricIndex={step % lyrics.length}
          primaryLine={currentLine.text}
          secondaryLine={nextLine.text}
          showMusicServicePicker={false}
          setShowMusicServicePicker={NOOP}
          showPlayOnPopover={false}
          setShowPlayOnPopover={NOOP}
          onOpenMediaSource={NOOP}
          onLaunchMusicService={NOOP}
          onPrev={NOOP}
          onPlayPause={NOOP}
          onNext={NOOP}
          onSeek={NOOP}
          onInteractionStart={NOOP}
          soundEffectsEnabled={false}
          t={t}
        />
      </RealExpandedIsland>

      <ShowcaseCursor
        x={cursorPos.x}
        y={cursorPos.y}
        clicking={cursorPos.clicking}
      />
    </RealIslandShowcaseHost>
  );
}

/**
 * 1:1 Real-App Scene: Control Center Popover, Clock Studio & All Apps
 * Mounts real `ControlCenterMenuPopover`, `HeroClock` + `ClockCustomizerPanel`,
 * and `AllAppsOverlay` inside the real `.notch-morph-shell`.
 */
export function ControlCenterClockAppsScene({ step, bodyColor, eyeColorHex,
  homeContent, topbarExtra, menuProps, clockProps, isLight = false,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const phase = [0, 0, 1, 1, 2][step];
  const vol = step ? 76 : 46;
  const clockStep = step === 3 ? 2 : 0;

  const clockFonts = [0, 2, 4];
  const clockColors = ['#ffffff', '#7dd3fc', '#c4b5fd'];
  const activeFontIdx = clockFonts[clockStep % clockFonts.length];
  const activeClockColor = clockColors[clockStep % clockColors.length];

  const badgeLabel =
    phase === 0
      ? langCode === 'tr'
        ? 'Denetim Merkezi'
        : 'Control Center'
      : phase === 1
        ? langCode === 'tr'
          ? 'Saat Stüdyosu'
          : 'Clock Studio'
        : langCode === 'tr'
          ? 'Tüm Uygulamalar'
          : 'All Apps';

  const demoShortcuts = useMemo(
    () => [
      { id: 'vscode', name: 'VS Code', icon: '' },
      { id: 'chrome', name: 'Chrome', icon: '' },
      { id: 'spotify', name: 'Spotify', icon: '' },
      { id: 'discord', name: 'Discord', icon: '' },
    ],
    []
  );

  return (
    <RealIslandShowcaseHost
      designWidth={650}
      designHeight={306}
      ambientRgb="96, 165, 250"
      langCode={langCode}
      badge={badgeLabel}
    >
      <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
        activeTab="home"
        topbarExtra={topbarExtra}
        isLight={isLight}
        appsOverlay={phase === 2 ? { onClose: NOOP, onManageApps: NOOP } : null}
        isCustomizingClock={phase === 1}
        showMenuOpen={phase === 0}
        overflowVisible={phase === 0}
        roboMood={phase === 0 ? 'curious' : 'normal'}
        outfit={outfit}
        seasonalOutfits={seasonalOutfits}
        langCode={langCode}
        menuSlot={
          phase === 0 ? (
            <ControlCenterMenuPopover
              volumePercent={vol}
              isMuted={false}
              onVolumeChange={NOOP}
              onVolumeCommit={NOOP}
              onToggleMute={NOOP}
              onVolumeDragStateChange={NOOP}
              updateState={{ state: 'up-to-date' }}
              quitConfirming={false}
              langCode={langCode}
              t={t}
              onClose={NOOP}
              onOpenAllApps={NOOP}
              onOpenCustomize={NOOP}
              onOpenSettings={NOOP}
              onCheckUpdates={NOOP}
              onFoldIn={NOOP}
              onQuitClick={NOOP}
              {...menuProps}
            />
          ) : null
        }
      >
        {phase === 2 ? (
          <AllAppsOverlay interactive={false}
            shortcuts={demoShortcuts}
            activeTab="home"
            currentMedia={{ hasSession: false }}
            timerRunning={false}
            now={new Date()}
            islandSettings={{ outfit, seasonalOutfits, bodyColor, eyeColorHex }}
            roboMood="happy"
            langCode={langCode}
            t={t}
            onSelectBuiltIn={NOOP}
            onOpenShortcut={NOOP}
            onManageApps={NOOP}
            onClose={NOOP}
            onDismissMenu={NOOP}
            onTapSound={NOOP}
          />
        ) : phase === 0 && homeContent ? homeContent : (
          <div className={`home-view ${phase === 1 ? 'is-clock-customizing' : 'is-layout-classic'}`}>
            <HeroClock
              timeStr="19:42"
              suffix=""
              fontIndex={clockProps?.clockFontIndex ?? activeFontIdx}
              color={clockProps?.clockColor ?? activeClockColor}
              sizePercent={phase === 1 ? clockProps?.clockSizePercent ?? 68 : 100}
              onClick={NOOP}
            />
            {phase === 1 && (
              <ClockCustomizerPanel
                clockFontIndex={activeFontIdx}
                onSelectFont={NOOP}
                textFontIndex={0}
                onSelectTextFont={NOOP}
                clockSizePercent={68}
                onChangeSizePercent={NOOP}
                onResetSize={NOOP}
                clockColor={activeClockColor}
                userPickedClockColor={clockStep > 0}
                onSelectPresetColor={NOOP}
                onSelectAdaptiveColor={NOOP}
                onSelectCustomColor={NOOP}
                clock24Hour={true}
                onChangeClock24Hour={NOOP}
                onResetAll={NOOP}
                onDone={NOOP}
                t={t}
                {...clockProps}
              />
            )}
          </div>
        )}
      </RealExpandedIsland>
    </RealIslandShowcaseHost>
  );
}

/**
 * 1:1 Real-App Scene: Notes Canvas, Bedo-Origin Notification Depth Stack & Peek
 * Mounts real `NotesCanvasView`, `NotifToastContent` + `NotifDepthStack`, and `PeekCard`.
 */
export function NotesCanvasPeekScene({ step, bodyColor, eyeColorHex,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const phase = [0, 1, 1, 2][step];
  const stackExpanded = step === 2;
  const textareaRef = useRef(null);
  const fileRef = useRef(null);
  const suppressRef = useRef(0);

  const demoNote = useMemo(
    () => ({
      id: 'demo-note-1',
      color: '#60a5fa',
      text:
        langCode === 'tr'
          ? 'Yayın Planı\nLiquid Glass not alanı, yapay zekâ özeti ve anlık dosya önizleme hazır.'
          : 'Launch Checklist\nLiquid Glass notes canvas, instant AI summary, and drag-and-drop files ready.',
      attachments: [],
    }),
    [langCode]
  );

  const notifItems = useMemo(
    () => [
      {
        id: 'n1',
        app: 'Messages',
        title: langCode === 'tr' ? 'Selin Yılmaz' : 'Alex Morgan',
        body:
          langCode === 'tr'
            ? 'Saat 19:00 lansmanı için her şey hazır mı?'
            : 'Ready for the 7:00 PM launch?',
      },
      {
        id: 'n2',
        app: 'Mail',
        title: 'GitHub Release',
        body:
          langCode === 'tr'
            ? 'v1.0.15 derlemesi başarıyla tamamlandı'
            : 'v1.0.15 build completed cleanly',
      },
      {
        id: 'n3',
        app: 'Calendar',
        title: langCode === 'tr' ? 'Tasarım İncelemesi' : 'Design Review',
        body: langCode === 'tr' ? '15 dakika içinde başlıyor' : 'Starts in 15 minutes',
      },
    ],
    [langCode]
  );

  const peekData = useMemo(
    () => ({
      id: 'peek-fx',
      kind: 'currency',
      title: '₺4.280,50',
      subtitle: '$120 USD',
      meta: { sourceCode: 'USD' },
      actions: [{ id: 'copy', label: langCode === 'tr' ? 'Kopyala' : 'Copy', kind: 'copy' }],
    }),
    [langCode]
  );

  const resolveDemoBrand = (item) => {
    if (item.app === 'Mail') return { rgb: '96, 165, 250', hex: '#60a5fa' };
    if (item.app === 'Calendar') return { rgb: '248, 113, 113', hex: '#f87171' };
    return { rgb: '52, 211, 153', hex: '#34d399' };
  };

  const renderDemoAvatar = (item) => {
    const Icon = item.app === 'Mail' ? Mail : item.app === 'Calendar' ? Calendar : MessageCircle;
    const bg =
      item.app === 'Mail'
        ? 'rgba(96, 165, 250, 0.22)'
        : item.app === 'Calendar'
          ? 'rgba(248, 113, 113, 0.22)'
          : 'rgba(52, 211, 153, 0.22)';
    const color =
      item.app === 'Mail' ? '#93c5fd' : item.app === 'Calendar' ? '#fca5a5' : '#6ee7b7';
    return (
      <span
        style={{
          width: 30,
          height: 30,
          borderRadius: 10,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: bg,
          color,
        }}
      >
        <Icon size={15} strokeWidth={2.2} />
      </span>
    );
  };

  const badgeLabel =
    phase === 0
      ? langCode === 'tr'
        ? 'Notlar'
        : 'Notes Canvas'
      : phase === 1
        ? langCode === 'tr'
          ? 'Bildirim Yığını'
          : 'Notification Stack'
        : 'Contextual Peek';

  return (
    <RealIslandShowcaseHost
      designWidth={phase === 0 ? 650 : 460}
      designHeight={phase === 0 ? 296 : 230}
      centered={phase === 2}
      ambientRgb={phase === 1 ? '52, 211, 153' : '96, 165, 250'}
      langCode={langCode}
      badge={badgeLabel}
    >
      {phase === 0 ? (
        <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
          activeTab="notes"
          roboMood="normal"
          outfit={outfit}
          seasonalOutfits={seasonalOutfits}
          langCode={langCode}
        >
          <NotesCanvasView
            notesList={[demoNote]}
            activeNote={demoNote}
            activeNoteIndex={0}
            setActiveNoteIndex={NOOP}
            onAddNote={NOOP}
            onDeleteNote={NOOP}
            onDeleteNoteAt={NOOP}
            onUpdateActiveNote={NOOP}
            onHandleFiles={NOOP}
            onHandlePaste={NOOP}
            onRemoveAttachment={NOOP}
            onCopyAttachment={NOOP}
            noteSummaryOpen={false}
            setNoteSummaryOpen={NOOP}
            notePreviewAtt={null}
            setNotePreviewAtt={NOOP}
            noteDragOver={false}
            setNoteDragOver={NOOP}
            noteCopied={false}
            onCopyText={NOOP}
            noteAttCopiedId={null}
            noteTextareaRef={textareaRef}
            noteFileInputRef={fileRef}
            suppressHoverCollapseUntilRef={suppressRef}
            t={t}
          />
        </RealExpandedIsland>
      ) : phase === 1 ? (
        <div style={{ position: 'relative', width: 396, display: 'flex', justifyContent: 'center' }}>
          <div
            className="notch-morph-shell state-notif-toast style-attached"
            style={{
              '--dynamic-notif-w': '396px',
              '--dynamic-notif-h': '60px',
              '--notif-accent-rgb': '52, 211, 153',
              '--notif-accent-hex': '#34d399',
            }}
          >
            <div className="morph-layer layer-notif-toast is-visible">
              <NotifToastContent
                avatarNode={renderDemoAvatar(notifItems[0])}
                presentation={{
                  app: notifItems[0].app,
                  title: notifItems[0].title,
                  subtitle: notifItems[0].body,
                }}
                notifKey="demo-n1"
                stackCount={notifItems.length}
                onDismiss={NOOP}
              />
            </div>
          </div>

          <NotifDepthStack
            visible={true}
            items={notifItems}
            primaryWidth={396}
            primaryHeight={60}
            islandScale={1}
            islandStyle="Attached"
            isExpandedStack={stackExpanded}
            langCode={langCode}
            t={t}
            resolveBrand={resolveDemoBrand}
            resolvePresentation={(item) => ({
              app: item.app,
              title: item.title,
              subtitle: item.body,
            })}
            renderAvatar={(item) => renderDemoAvatar(item)}
            renderText={(txt) => txt}
            onHoverChange={NOOP}
            onOpenNotification={NOOP}
            onDismissNotification={NOOP}
            onOpenHistory={NOOP}
          />
        </div>
      ) : (
        <div
          className="notch-morph-shell state-peek style-floating"
          style={{
            '--dynamic-peek-w': '340px',
            '--dynamic-peek-h': '54px',
            width: 340,
            height: 54,
            borderRadius: 20,
          }}
        >
          <PeekCard
            data={peekData}
            lang={langCode}
            totalMs={6000}
            isPaused={true}
            onHoverChange={NOOP}
            onAction={NOOP}
            onDismiss={NOOP}
          />
        </div>
      )}
    </RealIslandShowcaseHost>
  );
}

/**
 * 1:1 Real-App Scene: Compact Focus Bar & Focus Precision Ruler
 * Mounts the actual production `FocusCompactBar` and `FocusTabView`.
 */
export function NativeMemoryEfficiencyScene({ step, bodyColor, eyeColorHex,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const tick = step;
  const rulerRef = useRef(null);

  const showExpandedFocus = tick >= 3;
  const mediaPeeking = tick === 1;
  const remainingSec = 24 * 60 + 18 - tick;
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');
  const formatted = `${mm}:${ss}`;

  const demoMedia = useMemo(
    () => ({
      title: 'Midnight Echo',
      artist: 'Kairo',
      thumbnail: DEMO_COVER_AURORA,
    }),
    []
  );

  return (
    <RealIslandShowcaseHost
      designWidth={showExpandedFocus ? 650 : 320}
      designHeight={showExpandedFocus ? 296 : 120}
      centered={!showExpandedFocus}
      ambientRgb="255, 159, 10"
      langCode={langCode}
      badge={
        showExpandedFocus
          ? langCode === 'tr'
            ? 'Odak Zamanlayıcısı'
            : 'Focus Timer'
          : langCode === 'tr'
            ? 'Kompakt Odak Çubuğu'
            : 'Compact Focus Bar'
      }
    >
      <AnimatePresence mode="wait">
        {!showExpandedFocus ? (
          <motion.div
            key="compact-focus"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.24 }}
            className="notch-morph-shell state-focus-bar-media style-floating"
            style={{
              width: mediaPeeking ? 216 : 132,
              height: 30,
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              '--music-accent-rgb': '129, 140, 248',
              '--music-accent-hex': '#818cf8',
            }}
          >
            <FocusCompactBar
              timerSeconds={remainingSec}
              focusMinutes={25}
              formattedTime={formatted}
              mediaActive={true}
              mediaPeeking={mediaPeeking}
              currentMedia={demoMedia}
              musicAccent={{ rgb: '129, 140, 248', hex: '#818cf8', hasColor: true }}
              islandMusicColour={true}
              onOpenMusic={NOOP}
              onOpenFocus={NOOP}
            />
          </motion.div>
        ) : (
          <motion.div
            key="expanded-focus"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.24 }}
          >
            <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
              activeTab="timer"
              roboMood="focus"
              outfit={outfit}
              seasonalOutfits={seasonalOutfits}
              langCode={langCode}
            >
              <FocusTabView
                timerSeconds={remainingSec}
                focusMinutes={25}
                timerRunning={true}
                isDraggingRuler={false}
                rulerRef={rulerRef}
                clockFontIndex={0}
                isLightTheme={false}
                formattedTime={formatted}
                doneAtTimeStr="20:06"
                onAdd5Min={NOOP}
                onStop={NOOP}
                onToggleRun={NOOP}
                onRulerMouseDown={NOOP}
                t={t}
              />
            </RealExpandedIsland>
          </motion.div>
        )}
      </AnimatePresence>
    </RealIslandShowcaseHost>
  );
}
