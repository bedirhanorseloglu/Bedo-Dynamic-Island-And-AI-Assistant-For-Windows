import React, { Suspense, lazy } from 'react';
import { ChevronRight, Music, Pause, Play, Timer } from 'lucide-react';
import GridHomeLayout from '../home-layouts/GridHomeLayout.jsx';
import DialHomeLayout from '../home-layouts/DialHomeLayout.jsx';
import MinimalHomeLayout from '../home-layouts/MinimalHomeLayout.jsx';
import HeroClock from '../../HeroClock';
import RoboEyes from '../../RoboEyes';
import { HomeLiveAndContextStrip } from '../LiveActivityBar';
import { CLOCK_DEFAULT_PREFERENCES } from '../clock/clockCustomizerState.mjs';
import { DEFAULT_CLOCK_SIZE_PERCENT } from '../clock/clockScale.mjs';
import { playRoboSound } from '../../sounds';
const ClockCustomizerPanel = lazy(() => import('../clock/ClockCustomizerPanel.jsx'));

export default function HomeTabView({ activeTab, agendaItems, appContext, bedoMicLevel, bedoStatus, clock24Hour, clockColor, clockDisplay, clockFontIndex, clockSizePercent, currentLayoutId, currentMedia, documentVisible, effectiveClockColor, focusMinutes, formatTimerBig, handleLaunchMusicService, handleOpenMediaSource, handlePlayPause, handleSelectTextFont, isCustomizingClock, islandMode, islandSettings, langCode, lastBedoWakeAtRef, musicAccent, notesList, now, pythonBootstrapStatus, roboMood, roboReaction, setActiveTab, setClock24Hour, setClockColor, setClockFontIndex, setClockSizePercent, setFocusMinutes, setIsCustomizingClock, setIslandOverlay, setRoboMood, setSelectedAiProvider, setShowMusicServicePicker, setTimerRunning, setTimerSeconds, setUserPickedClockColor, showMusicServicePicker, t, textFontIndex, timerRunning, timerSeconds, triggerRoboReaction, userPickedClockColor }) {
  return (
                      <div className={`home-view ${isCustomizingClock ? 'is-clock-customizing' : `is-layout-${currentLayoutId}`}`}>
                        {!isCustomizingClock && currentLayoutId === 'grid' ? (
                          <GridHomeLayout
                            now={now}
                            currentMedia={currentMedia}
                            timerSeconds={timerSeconds}
                            timerRunning={timerRunning}
                            focusMinutes={focusMinutes}
                            agendaItems={agendaItems}
                            notesList={notesList}
                            bedoStatus={bedoStatus}
                            bedoMicLevel={bedoMicLevel}
                            roboMood={roboMood}
                            roboReaction={roboReaction}
                            islandSettings={islandSettings}
                            documentVisible={documentVisible}
                            islandMode={islandMode}
                            langCode={langCode}
                            t={t}
                            onOpenMusic={() => {
                              if (!currentMedia.hasSession) {
                                playRoboSound('tap', islandSettings.soundEffects !== false);
                              }
                              setActiveTab('music');
                            }}
                            onTogglePlayPause={handlePlayPause}
                            onOpenTimer={() => setActiveTab('timer')}
                            onToggleTimer={() => {
                              playRoboSound('tap', islandSettings.soundEffects !== false);
                              setTimerRunning((r) => !r);
                            }}
                            onOpenBedo={() => {
                              if (bedoStatus.paused) {
                                lastBedoWakeAtRef.current = Date.now();
                                window.twocode?.bedoSetPaused?.(false);
                                setRoboMood('listening');
                                triggerRoboReaction('happy', 5, 1100);
                                playRoboSound('curious', islandSettings.soundEffects !== false);
                              } else {
                                playRoboSound('tap', islandSettings.soundEffects !== false);
                              }
                              setSelectedAiProvider('Bedo');
                              setActiveTab('robo');
                            }}
                            onOpenAgenda={() => setActiveTab('agenda')}
                            onOpenNotes={() => setActiveTab('note')}
                          />
                        ) : !isCustomizingClock && currentLayoutId === 'dial' ? (
                          <DialHomeLayout
                            now={now}
                            clockDisplay={clockDisplay}
                            clockColor={effectiveClockColor}
                            timerRunning={timerRunning}
                            timerSeconds={timerSeconds}
                            focusMinutes={focusMinutes}
                            currentMedia={currentMedia}
                            langCode={langCode}
                            t={t}
                            onCustomizeClock={() => setIsCustomizingClock(true)}
                            onOpenTab={(tab) => setActiveTab(tab)}
                            onToggleTimer={() => {
                              playRoboSound('tap', islandSettings.soundEffects !== false);
                              setTimerRunning((r) => !r);
                            }}
                            onSelectFocusMinutes={(mins) => {
                              playRoboSound('tap', islandSettings.soundEffects !== false);
                              setFocusMinutes(mins);
                              setTimerSeconds(mins * 60);
                            }}
                            onTogglePlayPause={handlePlayPause}
                          />
                        ) : !isCustomizingClock && currentLayoutId === 'minimal' ? (
                          <MinimalHomeLayout
                            clockDisplay={clockDisplay}
                            clockFontIndex={clockFontIndex}
                            clockColor={effectiveClockColor}
                            clockSizePercent={clockSizePercent}
                            timerRunning={timerRunning}
                            timerSeconds={timerSeconds}
                            currentMedia={currentMedia}
                            onCustomizeClock={() => setIsCustomizingClock(true)}
                            onOpenTab={(tab) => setActiveTab(tab)}
                          />
                        ) : (
                        <>
                        <HeroClock
                          timeStr={clockDisplay.time}
                          suffix={clockDisplay.suffix}
                          fontIndex={clockFontIndex}
                          color={effectiveClockColor}
                          sizePercent={clockSizePercent}
                          onClick={() => setIsCustomizingClock((value) => !value)}
                        />

                        {isCustomizingClock ? (
                          <Suspense fallback={null}>
                          <ClockCustomizerPanel
                            clockFontIndex={clockFontIndex}
                            onSelectFont={setClockFontIndex}
                            textFontIndex={textFontIndex}
                            onSelectTextFont={handleSelectTextFont}
                            clockSizePercent={clockSizePercent}
                            onChangeSizePercent={setClockSizePercent}
                            onResetSize={() => setClockSizePercent(DEFAULT_CLOCK_SIZE_PERCENT)}
                            clockColor={clockColor}
                            userPickedClockColor={userPickedClockColor}
                            onSelectPresetColor={(hex) => {
                              setClockColor(hex);
                              setUserPickedClockColor(true);
                            }}
                            onSelectAdaptiveColor={() => {
                              setUserPickedClockColor(false);
                              setClockColor('#7ea6d8');
                            }}
                            onSelectCustomColor={(hex) => {
                              setClockColor(hex);
                              setUserPickedClockColor(true);
                            }}
                            clock24Hour={clock24Hour}
                            onChangeClock24Hour={setClock24Hour}
                            onResetAll={() => {
                              setClockFontIndex(CLOCK_DEFAULT_PREFERENCES.fontIndex);
                              handleSelectTextFont(CLOCK_DEFAULT_PREFERENCES.textFontIndex);
                              setClockSizePercent(CLOCK_DEFAULT_PREFERENCES.sizePercent);
                              setUserPickedClockColor(false);
                              setClockColor('#7ea6d8');
                              setClock24Hour(CLOCK_DEFAULT_PREFERENCES.clock24Hour);
                            }}
                            onDone={() => setIsCustomizingClock(false)}
                            t={t}
                          />
                          </Suspense>
                        ) : (
                          <>
                            <HomeLiveAndContextStrip
                              liveActivity={null}
                              appContext={appContext}
                              onOpenMirror={() => setIslandOverlay('mirror')}
                            />
                            <div className="home-cards-row">
                              {/* Left Card: Bedo Live Liquid Glass Quick Card */}
                              <div
                                className={`home-card jobs-card bedo-home-card ${bedoStatus.paused ? 'is-sleeping' : `tone-${bedoStatus.jarvisState === 'SPEAKING' ? 'speaking' : bedoStatus.jarvisState === 'THINKING' ? 'thinking' : 'listening'}`}`}
                                onClick={() => {
                                  if (bedoStatus.paused) {
                                    lastBedoWakeAtRef.current = Date.now();
                                    window.twocode?.bedoSetPaused?.(false);
                                    setRoboMood('listening');
                                    triggerRoboReaction('happy', 5, 1100);
                                    playRoboSound('curious', islandSettings.soundEffects !== false);
                                  } else {
                                    playRoboSound('tap', islandSettings.soundEffects !== false);
                                  }
                                  setSelectedAiProvider('Bedo');
                                  setActiveTab('robo');
                                }}
                                title="Bedo"
                              >
                                <div className="bedo-home-orb" aria-hidden="true">
                                  <RoboEyes
                                    mood={bedoStatus.paused ? 'sleepy' : roboMood}
                                    reaction={roboReaction}
                                    micLevel={bedoMicLevel}
                                    showMouth={true}
                                    size="mini"
                                    trackCursor={false}
                                    blinkingEnabled={islandSettings.blinkingEnabled !== false}
                                    outfit={islandSettings.outfit || 'None'}
                                    seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
                    countryCode={islandSettings.countryCode || 'AUTO'}
                                    active={documentVisible && islandMode === 'expanded' && activeTab === 'home'}
                                  />
                                </div>
                                <div className="home-card-meta">
                                  <strong className="bedo-home-name">Bedo</strong>
                                  <span className="home-card-sub bedo-home-status">
                                    {(() => {
                                      const hasGem = Boolean(islandSettings.geminiApiKey?.trim());
                                      const hasOai = Boolean((islandSettings.codexApiKey || islandSettings.openaiApiKey)?.trim());
                                      const hasCl = Boolean(islandSettings.claudeApiKey?.trim());
                                      if (!hasGem && !hasOai && !hasCl && !bedoStatus.running) {
                                        return langCode === 'tr' ? 'API Anahtarı Gerekli' : 'API Key Needed';
                                      }
                                      if (!bedoStatus.running && hasGem) {
                                        if (pythonBootstrapStatus.state === 'downloading-python' || pythonBootstrapStatus.state === 'installing-deps') {
                                          return langCode === 'tr' ? 'Ses Kuruluyor...' : 'Setting Up Voice...';
                                        }
                                        return 'Gemini';
                                      }
                                      if (!bedoStatus.running && !hasGem) {
                                        if (hasOai) return 'GPT';
                                        if (hasCl) return 'Claude';
                                      }
                                      if (bedoStatus.paused) return langCode === 'tr' ? 'Uyku Modu' : 'Sleep Mode';
                                      if (!bedoStatus.running) return langCode === 'tr' ? 'Çevrimdışı' : 'Offline';
                                      if (bedoStatus.jarvisState === 'SPEAKING') return langCode === 'tr' ? 'Konuşuyor' : 'Speaking';
                                      if (bedoStatus.jarvisState === 'THINKING') return langCode === 'tr' ? 'Düşünüyor' : 'Thinking';
                                      return langCode === 'tr' ? 'Dinliyor' : 'Listening';
                                    })()}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className="circle-white-btn"
                                  aria-label="Bedo"
                                >
                                  <Play
                                    size={13}
                                    fill="currentColor"
                                    color="currentColor"
                                    strokeWidth={2.2}
                                    style={{ marginLeft: 1 }}
                                  />
                                </button>
                              </div>

                              {/* Middle Card: Live Windows Media with crimson placeholder & ambient color */}
                              <div
                                className={`home-card media-mini-card ${musicAccent.hasColor ? 'tinted-media-card' : ''
                                  } ${!currentMedia.hasSession ? 'is-nothing-playing' : ''} ${!currentMedia.hasSession && showMusicServicePicker
                                    ? 'service-picker-open'
                                    : ''
                                  }`}
                                onClick={() => {
                                  if (!currentMedia.hasSession) {
                                    playRoboSound('tap', islandSettings.soundEffects !== false);
                                    setShowMusicServicePicker((p) => !p);
                                  } else {
                                    setActiveTab('music');
                                  }
                                }}
                                title={
                                  !currentMedia.hasSession
                                    ? t('home.startMusicHint')
                                    : t('home.openMusicView')
                                }
                              >
                                {!currentMedia.hasSession && showMusicServicePicker ? (
                                  <div
                                    className="music-service-picker-row"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      className="music-service-logo-btn spotify-btn"
                                      onClick={(e) => handleLaunchMusicService(e, 'spotify')}
                                      title={t('home.openSpotify')}
                                    >
                                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none">
                                        <circle cx="12" cy="12" r="11" fill="#1ED760" />
                                        <path
                                          d="M16.9 10.6C13.9 8.8 8.9 8.6 6.1 9.5C5.6 9.6 5.1 9.4 5 8.9C4.9 8.4 5.1 7.9 5.6 7.8C8.9 6.8 14.4 7 17.9 9.1C18.3 9.3 18.5 9.9 18.2 10.3C18 10.7 17.4 10.9 16.9 10.6ZM16.8 13.5C16.6 13.9 16.1 14 15.7 13.7C13.2 12.2 9.4 11.7 6.5 12.6C6.1 12.7 5.6 12.5 5.5 12.1C5.4 11.7 5.6 11.2 6 11.1C9.4 10.1 13.6 10.6 16.5 12.4C16.9 12.6 17 13.1 16.8 13.5ZM15.5 16.3C15.3 16.6 14.9 16.7 14.6 16.5C12.4 15.2 9.7 14.9 6.6 15.6C6.3 15.7 5.9 15.5 5.8 15.1C5.7 14.8 5.9 14.4 6.3 14.3C9.8 13.5 12.8 13.8 15.3 15.3C15.6 15.5 15.7 16 15.5 16.3Z"
                                          fill="#000000"
                                        />
                                      </svg>
                                      <span>Spotify</span>
                                    </button>

                                    <button
                                      type="button"
                                      className="music-service-logo-btn ytmusic-btn"
                                      onClick={(e) => handleLaunchMusicService(e, 'ytmusic')}
                                      title={t('home.openYtMusic')}
                                    >
                                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none">
                                        <circle cx="12" cy="12" r="11" fill="#FF0033" />
                                        <circle
                                          cx="12"
                                          cy="12"
                                          r="6.2"
                                          stroke="#FFFFFF"
                                          strokeWidth="1.4"
                                        />
                                        <polygon points="10.4,9.3 15.2,12 10.4,14.7" fill="#FFFFFF" />
                                      </svg>
                                      <span>YT Music</span>
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    {currentMedia.thumbnail ? (
                                      <img
                                        src={currentMedia.thumbnail}
                                        alt=""
                                        className="mini-card-cover"
                                        onClick={currentMedia.hasSession ? handleOpenMediaSource : undefined}
                                        title={currentMedia.hasSession ? t('home.openMediaSource') : undefined}
                                        style={currentMedia.hasSession ? { cursor: 'pointer' } : undefined}
                                      />
                                    ) : (
                                      <div
                                        className="mini-card-cover crimson-placeholder-cover"
                                        onClick={currentMedia.hasSession ? handleOpenMediaSource : undefined}
                                        title={currentMedia.hasSession ? t('home.openMediaSource') : undefined}
                                        style={currentMedia.hasSession ? { cursor: 'pointer' } : undefined}
                                      >
                                        <Music size={16} strokeWidth={1.9} />
                                      </div>
                                    )}
                                    <div className="home-card-meta truncate">
                                      <strong className="home-card-title">
                                        {currentMedia.title}
                                      </strong>
                                      {currentMedia.hasSession ? (
                                        currentMedia.artist && (
                                          <span className="home-card-sub">
                                            {currentMedia.artist}
                                          </span>
                                        )
                                      ) : (
                                        <span className="home-card-sub">
                                          {t('music.openMusic')}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      className={`circle-white-btn ${!currentMedia.hasSession ? 'nothing-play-btn' : ''
                                        }`}
                                      onClick={handlePlayPause}
                                      aria-label="Play or Pause"
                                    >
                                      {currentMedia.isPlaying ? (
                                        <Pause size={13} fill="currentColor" color="currentColor" strokeWidth={2.2} />
                                      ) : (
                                        <Play
                                          size={13}
                                          fill="currentColor"
                                          color="currentColor"
                                          strokeWidth={2.2}
                                          style={{ marginLeft: 1 }}
                                        />
                                      )}
                                    </button>
                                  </>
                                )}
                              </div>

                              {/* Right Card: Focus Timer */}
                              <div
                                className="home-card focus-mini-card"
                                onClick={() => setActiveTab('timer')}
                                title={t('home.openFocusTimer')}
                              >
                                <div className="home-card-meta">
                                  <strong className="home-card-big mono">
                                    {formatTimerBig(timerSeconds)}
                                  </strong>
                                  <span className="home-card-sub">
                                    {t('home.focusLabel')}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className="circle-white-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    playRoboSound('tap', islandSettings.soundEffects !== false);
                                    setTimerRunning((r) => !r);
                                  }}
                                  aria-label={t('home.startOrPauseFocus')}
                                >
                                  {timerRunning ? (
                                    <Pause size={14} fill="currentColor" color="currentColor" strokeWidth={2.2} />
                                  ) : (
                                    <Play
                                      size={14}
                                      fill="currentColor"
                                      color="currentColor"
                                      strokeWidth={2.2}
                                      style={{ marginLeft: 1 }}
                                    />
                                  )}
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                        </>
                        )}
                      </div>
  );
}
