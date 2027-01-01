import { RestingFace } from './ReleaseArchiveScenes';
import React, { useMemo } from 'react';
import { evaluatePeek } from '../../peek/index.mjs';
import { NotificationAvatar } from '../../notifications/notificationVisuals.jsx';
import { computeNotifToastHeight } from '../../notifications/notifToastSizing.mjs';
import OperatorLiveStrip from '../operator/OperatorLiveStrip.jsx';
import PeekCard, { computePeekDimensions } from '../peek/PeekCard.jsx';
import MusicTabView from '../MusicTabView.jsx';
import DialHomeLayout from '../home-layouts/DialHomeLayout.jsx';
import ModesTabView from '../modes/ModesTabView.jsx';
import HeroClock from '../../HeroClock';
import NotifToastLayer from '../island/NotifToastLayer.jsx';
import NotifDepthStack from '../notifications/NotifDepthStack.jsx';
import { useShellMotion } from '../island/useShellMotion.js';
import { DEFAULT_RULES_BY_MODE } from '../../modes/modesState.mjs';
import { createTranslator } from '../../i18n';
import {
  DEMO_COVER_AURORA,
  RealExpandedIsland,
  RealIslandShowcaseHost,
} from './RealIslandShowcaseHost.jsx';

const NOOP = () => {};

/**
 * 1:1 Real-App Scene: Bedo Operator Live Strip
 */
export function RealOperatorScene({ step, bodyColor, eyeColorHex, outfit = 'None', seasonalOutfits = false, langCode = 'tr' }) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const stepIdx = step;

  const steps =
    langCode === 'tr'
      ? [
          { state: 'running', stepIndex: 2, stepLabel: 'Takvim etkinliği oluşturuluyor...', goal: 'Yarın 14:00 toplantı ekle' },
          { state: 'running', stepIndex: 3, stepLabel: 'Katılımcılar doğrulanıyor...', goal: 'Yarın 14:00 toplantı ekle' },
          { state: 'completed', stepIndex: 4, lastSummary: 'Etkinlik başarıyla eklendi', goal: 'Yarın 14:00 toplantı ekle' },
        ]
      : [
          { state: 'running', stepIndex: 2, stepLabel: 'Creating calendar event...', goal: 'Add 2 PM meeting tomorrow' },
          { state: 'running', stepIndex: 3, stepLabel: 'Confirming invitees...', goal: 'Add 2 PM meeting tomorrow' },
          { state: 'completed', stepIndex: 4, lastSummary: 'Event added cleanly', goal: 'Add 2 PM meeting tomorrow' },
        ];

  return (
    <RealIslandShowcaseHost
      designWidth={480}
      designHeight={140}
      centered={true}
      ambientRgb="96, 165, 250"
      langCode={langCode}
    >
      <div
        className="notch-morph-shell state-operator-live style-floating"
        style={{ width: 344, height: steps[stepIdx].state === 'completed' ? 64 : 56, padding: '0 12px' }}
      >
        <OperatorLiveStrip
          operatorState={steps[stepIdx]}
          settings={{ outfit, seasonalOutfits, bodyColor, eyeColorHex, language: langCode }}
          t={t}
          onApprove={NOOP}
          onReject={NOOP}
          onStop={NOOP}
          onSteer={NOOP}
          onToggleSteeringOpen={NOOP}
          onToggleVoiceSteer={NOOP}
          onExpandToBedo={NOOP}
        />
      </div>
    </RealIslandShowcaseHost>
  );
}

const peekSamples = ['100 USD', '2 gram altın', '10 km', '#0A84FF', 'https://example.com/design?utm_source=demo'];

export function RealContextualPeekScene({ step, langCode = 'tr' }) {
  const data = evaluatePeek(peekSamples[step] || peekSamples[0], {
    lang: langCode,
    fxData: { ratesToTry: { USD: 42.8 }, goldToTry: { GRAM_ALTIN: 5650 } },
  });
  return (
    <RealIslandShowcaseHost designWidth={420} designHeight={130} centered langCode={langCode}>
      <div className="notch-morph-shell state-peek style-floating" style={computePeekDimensions(data, langCode)}>
        <PeekCard data={data} lang={langCode} isPaused />
      </div>
    </RealIslandShowcaseHost>
  );
}
/**
 * 1:1 Real-App Scene: Music Studio & Dial Home Layout
 */
export function RealMusicStudioLayoutsScene({ step, bodyColor, eyeColorHex,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const showDial = step === 1;

  const currentMedia = useMemo(
    () => ({
      hasSession: true,
      isPlaying: true,
      title: 'Midnight Echo',
      artist: 'Kairo',
      appName: 'Spotify',
      thumbnail: DEMO_COVER_AURORA,
      duration: 214,
      position: 78,
      positionUpdatedAt: Date.now(),
      lyrics: [],
    }),
    []
  );

  return (
    <RealIslandShowcaseHost
      designWidth={650}
      designHeight={296}
      ambientRgb="129, 140, 248"
      langCode={langCode}
    >
      <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
        activeTab={showDial ? 'home' : 'music'}
        hasCoverColor={!showDial}
        musicAccentRgb="129, 140, 248"
        musicAccentHex="#818cf8"
        roboMood="happy"
        outfit={outfit}
        seasonalOutfits={seasonalOutfits}
        langCode={langCode}
      >
        {showDial ? (
          <div className="home-view is-layout-dial">
            <DialHomeLayout
              now={new Date()}
              clockDisplay={{ time: '19:42', suffix: '' }}
              clockColor="#ffffff"
              timerRunning={true}
              timerSeconds={1450}
              focusMinutes={25}
              currentMedia={currentMedia}
              langCode={langCode}
              t={t}
              onCustomizeClock={NOOP}
              onOpenTab={NOOP}
              onToggleTimer={NOOP}
              onSelectFocusMinutes={NOOP}
              onTogglePlayPause={NOOP}
            />
          </div>
        ) : (
          <MusicTabView
            currentMedia={currentMedia}
            active={true}
            hasSyncedLyrics={false}
            hasAvailableLyrics={false}
            lyricsEnabled={false}
            onToggleLyrics={NOOP}
            activeLyricIndex={-1}
            primaryLine=""
            secondaryLine=""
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
        )}
      </RealExpandedIsland>
    </RealIslandShowcaseHost>
  );
}

/**
 * 1:1 Real-App Scene: Smart Modes (Focus, Meeting, Game)
 */
export function RealWardrobeModesScene({ step, bodyColor, eyeColorHex,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const modes = ['focus', 'meeting', 'game'];
  const idx = step;

  return (
    <RealIslandShowcaseHost
      designWidth={650}
      designHeight={296}
      ambientRgb="96, 165, 250"
      langCode={langCode}
    >
      <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
        activeTab="sleep" activeMode={modes[idx]}
        roboMood="happy"
        outfit={outfit}
        seasonalOutfits={seasonalOutfits}
        langCode={langCode}
      >
        <ModesTabView
          activeMode={modes[idx]}
          rulesByMode={DEFAULT_RULES_BY_MODE}
          onSelectMode={NOOP}
          onToggleRule={NOOP}
          onOpenFocusGuardSettings={NOOP}
          focusGuardApps={['discord.exe', 'steam.exe']}
          focusGuardCustom={[]}
          focusMinutes={25}
          settingsDnd={false}
          settingsNotificationsOff={false}
          t={t}
        />
      </RealExpandedIsland>
    </RealIslandShowcaseHost>
  );
}

/**
 * 1:1 Real-App Scene: Liquid Glass Light & Dark Theme Transition
 */
export function RealLiquidGlassLightScene({ step, bodyColor, eyeColorHex,
  outfit = 'None',
  seasonalOutfits = false,
  langCode = 'tr',
}) {
  const isLight = step === 1;

  return (
    <RealIslandShowcaseHost
      designWidth={650}
      designHeight={296}
      lightBackdrop={isLight}
      ambientRgb={isLight ? '147, 197, 253' : '96, 165, 250'}
      langCode={langCode}
    >
      <RealExpandedIsland bodyColor={bodyColor} eyeColorHex={eyeColorHex}
        activeTab="home"
        isLight={isLight}
        roboMood={isLight ? 'happy' : 'normal'}
        outfit={outfit}
        seasonalOutfits={seasonalOutfits}
        langCode={langCode}
      >
        <div className="home-view is-layout-classic">
          <HeroClock
            timeStr="19:42"
            suffix=""
            fontIndex={0}
            color={isLight ? '#0f172a' : '#ffffff'}
            sizePercent={100}
            onClick={NOOP}
          />
        </div>
      </RealExpandedIsland>
    </RealIslandShowcaseHost>
  );
}

/**
 * 1:1 Real-App Scene: Island-Only Notification Banner
 */
export function RealIslandOnlyBannersScene({ step, appearance, langCode = 'tr' }) {
  const visible = step > 0 && step < 4;
  const mode = visible ? 'notif-toast' : 'idle';
  const motion = useShellMotion(mode);
  const t = createTranslator(langCode);
  const presentation = {
    id: 'island-only-demo',
    app: 'ChatGPT',
    sender: 'ChatGPT',
    title: langCode === 'tr' ? 'Bildirim önizlemesi' : 'Notification preview',
    subtitle: langCode === 'tr'
      ? 'Yeni bildirimler Ada üzerinde görünür.'
      : 'New notifications appear on the Island.',
  };
  const second = {
    id: 'second', app: 'WhatsApp', sender: 'Deniz', title: 'Deniz',
    subtitle: langCode === 'tr' ? 'Akşam görüşürüz.' : 'See you tonight.',
  };
  const items = step === 1 || step === 2 ? [presentation, second] : [presentation];
  const brand = item => item.id === second.id
    ? { brand: 'whatsapp', rgb: '37, 211, 102' }
    : { brand: 'openai', rgb: '16, 163, 127' };
  const { height } = computeNotifToastHeight({ ...presentation, width: 432, stackCount: items.length });
  return (
    <RealIslandShowcaseHost
      designWidth={476}
      designHeight={140}
      centered={true}
      ambientRgb="16, 163, 127"
      langCode={langCode}
    >
      <div
        data-motion={motion}
        className={'notch-morph-shell style-attached state-' + mode + (motion ? ' is-morphing' : '')}
        style={{
          '--dynamic-notif-w': '432px',
          '--dynamic-notif-h': height + "px",
          '--notif-accent-rgb': '16, 163, 127',
          '--notif-accent-hex': '#10a37f',
        }}
      >
        <div className={'morph-layer layer-idle' + (visible ? '' : ' is-visible')}>
          {!visible && <RestingFace appearance={appearance} />}
        </div>
        <NotifToastLayer
          activeToastBanner={presentation} notifPresentation={presentation}
          islandMode={mode} islandSettings={appearance} toastStayMs={2550}
          notifBrand={brand(presentation)} resolveNotifBrand={brand} toastNotifStack={items}
          isNotifStackHovered={step === 2 || step === 3} t={t}
          handleToastStackHoverChange={NOOP} handleCycleToastStack={NOOP}
          handleDismissToastNotification={NOOP} openNotification={NOOP}
        />
      </div>
      <NotifDepthStack
        visible={visible} items={items} primaryWidth={432} primaryHeight={height}
        dismissedId={step === 3 ? second.id : null} isExpandedStack={step === 2}
        langCode={langCode} t={t} resolveBrand={brand} resolvePresentation={item => item}
        renderAvatar={(item, accent) => (
          <NotificationAvatar banner={item} presentation={item} brand={accent.brand} roboAppearance={appearance} />
        )}
        renderText={text => text}
      />
    </RealIslandShowcaseHost>
  );
}
