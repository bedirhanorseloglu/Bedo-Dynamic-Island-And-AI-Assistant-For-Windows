import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Settings,
  Square,
  Video,
  VideoOff,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Scan,
} from 'lucide-react';
import RoboEyes from '../RoboEyes';
import BedoVoiceFace from './bedo/BedoVoiceFace';
import BedoConversation from './bedo/BedoConversation';
import {
  isBedoInitialising,
  resolveBedoInitStage,
  resolveBedoStatusLabel,
  shouldKeepOrbCentered,
} from '../bedo/initStageState.mjs';
import BedoProgress from './bedo/BedoProgress';
import CameraPreview from './bedo/CameraPreview';
import { BedoLiveAura, BedoReadyStatusLine, BedoTopStateWave } from './bedo/BedoReadyStage';
import BedoVolumePopover from './bedo/BedoVolumePopover';
// [Bedo Operator]
import OperatorAgentToggle from './operator/OperatorAgentToggle';
import {
  extractImageFromClipboard,
  extractImageFromFileList,
  hasImageInFileList,
} from '../operator/imageAttachment.mjs';
// [/Bedo Operator]

const STATE_LABELS = {
  tr: {
    INITIALISING: 'Hazırlanıyor',
    LISTENING: 'Dinliyor',
    THINKING: 'Düşünüyor',
    SPEAKING: 'Konuşuyor',
    ERROR: 'Bağlantı Hatası',
  },
  en: {
    INITIALISING: 'Initialising',
    LISTENING: 'Listening',
    THINKING: 'Thinking',
    SPEAKING: 'Speaking',
    ERROR: 'Connection Error',
  },
};

const EQ_WEIGHTS = [0.42, 0.72, 0.94, 1, 0.94, 0.72, 0.42];
const EQ_THRESHOLDS = [0.1, 0.2, 0.35, 0.5, 0.35, 0.2, 0.1];

const SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.82 };
const LAYOUT_SPRING = { type: 'spring', stiffness: 360, damping: 32, mass: 0.88 };

const SETUP_PROVIDERS = {
  gemini: {
    id: 'gemini',
    label: 'Gemini',
    placeholderTr: 'Gemini API anahtarı (AIzaSy... / AQ....)',
    placeholderEn: 'Gemini API key (AIzaSy... / AQ....)',
    descTr: 'Tüm özellikler için Gemini API önerilir.',
    descEn: 'Gemini API is recommended for all features.',
    url: 'https://aistudio.google.com/apikey',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    placeholderTr: 'OpenAI API anahtarı (sk-...)',
    placeholderEn: 'OpenAI API key (sk-...)',
    descTr: 'GPT ile yazış veya OpenAI Realtime ile konuş.',
    descEn: 'Chat with GPT or talk using OpenAI Realtime.',
    url: 'https://platform.openai.com/api-keys',
  },
  claude: {
    id: 'claude',
    label: 'Claude',
    placeholderTr: 'Anthropic API anahtarı (sk-ant-...)',
    placeholderEn: 'Anthropic API key (sk-ant-...)',
    descTr: 'Claude ile yazış veya Whisper ve Windows sesiyle konuş.',
    descEn: 'Chat with Claude or talk using Whisper and Windows speech.',
    url: 'https://console.anthropic.com/settings/keys',
  },
};

export default function BedoStage({
  status,
  systemMicMuted = false,
  speakerVolume = 1,
  speakerMuted = false,
  webcamFrame,
  micLevel = 0,
  roboMood,
  roboReaction,
  outfit = 'None',
  seasonalOutfits = false,
  countryCode = 'AUTO',
  blinkingEnabled = true,
  documentVisible,
  userTranscript,
  reply,
  loading,
  researchState = null,
  isStreaming = false,
  question,
  pendingBuddyImage = null,
  hasApiKey = true,
  activeProvider = null,
  pythonBootstrapStatus = null,
  langCode = 'tr',
  onQuestionChange,
  onSubmit,
  onClearBuddyImage,
  onValidateApiKey,
  onSaveApiKey,
  onOpenApiKeyPage,
  onOpenSettings,
  onToggleMute,
  onSpeakerVolumeChange,
  onToggleSpeakerMute,
  onTogglePause,
  onToggleWebcam,
  onStartBuddy,
  onCopyReply,
  onClearReply,
  onPokeEyes,
  // [Bedo Operator]
  operatorState = null,
  operatorAgentMode = false,
  operatorBusy = false,
  onToggleOperatorAgentMode,
  onAttachBuddyImage,
  onOperatorStop,
  onOperatorApprove,
  onOperatorReject,
  onMinimizeToOperatorPill,
  t,
  // [/Bedo Operator]
}) {
  const paused = Boolean(status?.paused);
  const muted = Boolean(status?.muted);
  const effectiveMicMuted = Boolean(systemMicMuted || muted);
  const webcamActive = Boolean(status?.webcamActive);
  const running = Boolean(status?.running);
  const jarvisState = status?.jarvisState || 'INITIALISING';
  const [copied, setCopied] = useState(false);
  const [resolvingApprovalId, setResolvingApprovalId] = useState(null);
  const activePendingApprovalId = operatorState?.pendingApproval?.approvalId || null;

  useEffect(() => {
    if (!activePendingApprovalId || activePendingApprovalId !== resolvingApprovalId) {
      setResolvingApprovalId(null);
    }
  }, [activePendingApprovalId]);
  const [launchState, setLaunchState] = useState(null);
  const [sendSeq, setSendSeq] = useState(0);
  const [setupProvider, setSetupProvider] = useState('gemini');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [showKeyPlain, setShowKeyPlain] = useState(false);
  const [activatingKey, setActivatingKey] = useState(false);
  const [keyError, setKeyError] = useState('');
  const replyScrollRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const launchTimerRef = useRef(null);
  const autoScrollPinnedRef = useRef(true);

  useEffect(() => {
    return () => {
      if (launchTimerRef.current) clearTimeout(launchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (pendingBuddyImage) {
      setTimeout(() => inputRef.current?.focus?.(), 60);
    }
  }, [pendingBuddyImage]);

  useEffect(() => {
    autoScrollPinnedRef.current = true;
    if (replyScrollRef.current) replyScrollRef.current.scrollTop = 0;
  }, [userTranscript]);

  useEffect(() => {
    const el = replyScrollRef.current;
    if (!el || !reply || !autoScrollPinnedRef.current) return;
    // Gentle, incremental follow during streaming so text never jumps abruptly inside the compact Island
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) return;
    const diff = maxScroll - el.scrollTop;
    if (diff > 2) {
      el.scrollTop += Math.min(8, Math.max(2, Math.ceil(diff * 0.22)));
    }
  }, [reply]);

  useEffect(() => {
    const el = replyScrollRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (el.scrollHeight <= el.clientHeight) return;
      e.preventDefault();
      e.stopPropagation();
      // Dampen large Windows wheel notches (~100-120px) down to ~22-26px (~1 line) for controlled Island reading
      const raw = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY;
      const step = Math.sign(raw) * Math.min(26, Math.max(10, Math.abs(raw) * 0.24));
      if (step < 0) autoScrollPinnedRef.current = false;
      el.scrollTop += step;
      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (distFromBottom <= 10) autoScrollPinnedRef.current = true;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [Boolean(reply || loading || researchState), status?.jarvisState, status?.paused]);

  const needsApiKey = !hasApiKey && !running;
  const isTextOnlyMode = !running && status?.available === false;

  const handleActivateApiKey = async (e) => {
    e?.preventDefault?.();
    const cleaned = apiKeyDraft.trim();
    if (!cleaned || activatingKey) return;
    setKeyError('');
    setActivatingKey(true);
    try {
      if (onValidateApiKey) {
        const res = await onValidateApiKey(setupProvider, cleaned);
        if (res && res.ok === false) {
          setKeyError(
            res.reason === 'network'
              ? (langCode === 'tr' ? 'Bağlantı kurulamadı. İnternetinizi kontrol edin.' : 'Connection failed. Check your internet.')
              : (langCode === 'tr' ? 'Geçersiz API anahtarı. Lütfen kontrol edin.' : 'Invalid API key. Please check and try again.')
          );
          setActivatingKey(false);
          return;
        }
      }
      await onSaveApiKey?.(setupProvider, cleaned);
      setApiKeyDraft('');
      setTimeout(() => setActivatingKey(false), 500);
    } catch {
      setKeyError(langCode === 'tr' ? 'Doğrulama başarısız oldu.' : 'Verification failed.');
      setActivatingKey(false);
    }
  };

  const isInitialising = isBedoInitialising(status);
  const isThinking = Boolean(loading || (!paused && running && jarvisState === 'THINKING'));
  const hasConversation = Boolean(loading || isThinking || operatorBusy || reply || userTranscript || researchState?.phase);
  const showInitStage = Boolean(isInitialising && !hasConversation);
  const initStageInfo = showInitStage ? resolveBedoInitStage(status, langCode) : null;

  const hasContent = Boolean(webcamActive || hasConversation || pendingBuddyImage);
  const isTop = !shouldKeepOrbCentered({ hasContent });
  const isMicLive = Boolean(running && !paused && !effectiveMicMuted && !showInitStage);
  const isCenteredReady = Boolean(!isTop && !paused && !showInitStage);
  const clampedSpeakerVol = Math.max(0, Math.min(1, Number.isFinite(Number(speakerVolume)) ? Number(speakerVolume) : 1));
  const effectiveSpeakerMuted = Boolean(speakerMuted || clampedSpeakerVol <= 0.001);
  const speakerVolPct = effectiveSpeakerMuted ? 0 : Math.round(clampedSpeakerVol * 100);
  const canSendNow = (!loading || operatorBusy) && Boolean(question.trim() || pendingBuddyImage);

  const auraMode = paused
    ? 'sleeping'
    : isThinking
      ? 'thinking'
      : showInitStage
        ? 'initialising'
        : jarvisState === 'SPEAKING'
          ? 'speaking'
          : jarvisState === 'ERROR' || (!running && status?.lastError)
            ? 'error'
            : 'listening';

  const isBootstrappingVoice =
    !running &&
    Boolean(activeProvider) &&
    (pythonBootstrapStatus?.state === 'downloading-python' ||
      pythonBootstrapStatus?.state === 'installing-deps');

  const statusText = resolveBedoStatusLabel({
    running,
    paused,
    jarvisState: isThinking ? 'THINKING' : jarvisState,
    effectiveMicMuted,
    activeProvider,
    isTextOnlyMode,
    isBootstrappingVoice,
    lastError: status?.lastError,
    langCode,
  });
  const statusTone = auraMode === 'listening' && effectiveMicMuted ? 'calm' : auraMode;

  const clampedMic = Math.min(1, Math.max(0, micLevel));

  const handleCopy = () => {
    onCopyReply?.();
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleSend = () => {
    if (!canSendNow) return;
    const trimmed = question.trim();
    const nextSeq = sendSeq + 1;
    setSendSeq(nextSeq);
    setLaunchState({ id: nextSeq, text: trimmed });
    if (launchTimerRef.current) clearTimeout(launchTimerRef.current);
    launchTimerRef.current = setTimeout(() => {
      setLaunchState((cur) => (cur?.id === nextSeq ? null : cur));
    }, 340);
    onSubmit?.();
  };

  const handlePasteScreenshot = async (e) => {
    if (typeof onAttachBuddyImage !== 'function') return;
    const dataUrl = await extractImageFromClipboard(
      e,
      () => window.twocode?.readClipboardImage?.()
    );
    if (dataUrl) {
      e.preventDefault();
      onAttachBuddyImage(dataUrl);
    }
  };

  const handleFileInputChange = async (e) => {
    const files = e.target?.files;
    if (files && files.length > 0 && typeof onAttachBuddyImage === 'function') {
      const dataUrl = await extractImageFromFileList(files);
      if (dataUrl) {
        onAttachBuddyImage(dataUrl);
      }
    }
    if (e.target) {
      e.target.value = '';
    }
  };

  const handleStageDragOver = (e) => {
    if (typeof onAttachBuddyImage !== 'function') return;
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleStageDrop = async (e) => {
    if (typeof onAttachBuddyImage !== 'function') return;
    const files = e.dataTransfer?.files;
    if (files && hasImageInFileList(files)) {
      e.preventDefault();
      e.stopPropagation();
      const dataUrl = await extractImageFromFileList(files);
      if (dataUrl) {
        onAttachBuddyImage(dataUrl);
      }
    }
  };

  if (needsApiKey) {
    const isTr = langCode === 'tr';
    const providerCfg = SETUP_PROVIDERS[setupProvider] || SETUP_PROVIDERS.gemini;
    const canSubmit = apiKeyDraft.trim().length >= 10 && !activatingKey;
    return (
      <motion.div
        key="bedo-api-setup"
        className="bedo-setup-screen"
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: -6 }}
        transition={SPRING}
      >
        {/* Ambient breathing aurora */}
        <div className="bedo-setup-aurora" aria-hidden="true">
          <span className="bedo-setup-blob blob-a" />
          <span className="bedo-setup-blob blob-b" />
        </div>

        {/* Hero Row */}
        <div className="bedo-setup-hero">
          <motion.button
            type="button"
            className="bedo-setup-orb-wrap"
            onClick={onPokeEyes}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={SPRING}
            aria-label="Bedo"
          >
            <div className="bedo-setup-orb">
              <RoboEyes
                mood={roboMood === 'normal' ? 'happy' : roboMood}
                reaction={roboReaction || 'happy'}
                size="normal"
                trackCursor={true}
                showMouth={false}
                outfit={outfit}
                seasonalOutfits={seasonalOutfits}
                countryCode={countryCode}
                blinkingEnabled={blinkingEnabled}
                active={documentVisible}
              />
            </div>
          </motion.button>

          <div className="bedo-setup-copy">
            <div className="bedo-setup-head-row">
              <motion.h3
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.06, duration: 0.32 }}
              >
                {isTr ? 'Bedo’yu Etkinleştir' : 'Activate Bedo'}
              </motion.h3>

              <div className="bedo-setup-providers" role="tablist" aria-label="AI Provider">
                {Object.values(SETUP_PROVIDERS).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={setupProvider === p.id}
                    className={`bedo-setup-provider-btn ${setupProvider === p.id ? 'active' : ''}`}
                    onClick={() => {
                      setSetupProvider(p.id);
                      setApiKeyDraft('');
                      setKeyError('');
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <motion.p
              key={keyError || setupProvider}
              className={keyError ? 'bedo-setup-error' : ''}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              {keyError || (isTr ? providerCfg.descTr : providerCfg.descEn)}
            </motion.p>
          </div>
        </div>

        {/* Bottom Interactive Action Dock */}
        <motion.form
          className="bedo-setup-dock"
          onSubmit={handleActivateApiKey}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.14, duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className={`bedo-setup-input-wrap ${keyError ? 'is-error' : ''}`}>
            <input
              type={showKeyPlain ? 'text' : 'password'}
              value={apiKeyDraft}
              onChange={(e) => {
                setApiKeyDraft(e.target.value);
                if (keyError) setKeyError('');
              }}
              placeholder={isTr ? providerCfg.placeholderTr : providerCfg.placeholderEn}
              autoComplete="off"
              spellCheck={false}
              aria-label={`${providerCfg.label} API Key`}
            />
            {apiKeyDraft && (
              <button
                type="button"
                className="bedo-setup-eye-btn"
                onClick={() => setShowKeyPlain((v) => !v)}
                aria-label={showKeyPlain ? 'Gizle' : 'Göster'}
              >
                {showKeyPlain ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
            )}
            <button
              type="submit"
              className={`bedo-setup-submit ${canSubmit ? 'is-ready' : ''}`}
              disabled={!canSubmit}
            >
              {activatingKey ? (
                <span>{isTr ? 'Kontrol...' : 'Checking...'}</span>
              ) : (
                <>
                  <span>{isTr ? 'Başlat' : 'Start'}</span>
                  <ArrowRight size={12} strokeWidth={2.4} />
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            className="bedo-setup-link-btn"
            onClick={() => onOpenApiKeyPage?.(providerCfg.url)}
            title={providerCfg.url}
          >
            <span>{isTr ? 'Anahtar Al' : 'Get Key'}</span>
            <ExternalLink size={11} strokeWidth={2.2} />
          </button>

          <button
            type="button"
            className="bedo-setup-icon-btn"
            onClick={onOpenSettings}
            title={isTr ? 'Ayarlar' : 'Settings'}
            aria-label={isTr ? 'Ayarlar' : 'Settings'}
          >
            <Settings size={13} strokeWidth={2} />
          </button>
        </motion.form>
      </motion.div>
    );
  }

  return (
    <LayoutGroup id="bedo-stage-layout">
      <motion.div
        className={`bedo-v2-shell ${isTop ? 'is-top' : 'is-centered'} ${webcamActive ? 'has-cam' : ''}`}
        data-aura={auraMode}
        onDragOver={handleStageDragOver}
        onDrop={handleStageDrop}
        initial={{ opacity: 0, scale: 0.98, y: -2 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING}
      >
        {/* Ana Sahne (Merkezde küre + alt input; aktifken üstte Bedo şeridi + orta sohbet + alt input) */}
        <div className="bedo-v2-stage-main">
          {/* Üst Satır: Küre + Durum + Sağ Kontroller */}
          <div className={`bedo-v2-top-row ${isTop ? 'is-top' : 'is-centered'}`}>
            {/* Bedo Küre + Durum (Uyurken ortada, uyanınca/yazınca üstte) */}
            <motion.div
              layout
              transition={LAYOUT_SPRING}
              className={`bedo-v2-orb-bar ${isTop ? 'is-top' : 'is-centered'}`}
            >
              <motion.div layout transition={LAYOUT_SPRING} className={`bedo-v2-orb-stage ${isTop ? 'is-top' : ''}`}>
                <BedoLiveAura
                  active={isCenteredReady}
                  auraMode={auraMode}
                  micLive={isMicLive && auraMode === 'listening'}
                  micLevel={clampedMic}
                  documentVisible={documentVisible}
                />
                <motion.button
                  type="button"
                  layout
                  className={`bedo-v2-orb ${auraMode} ${isTop ? 'is-top' : ''}`}
                  onClick={onTogglePause}
                  transition={LAYOUT_SPRING}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.93 }}
                  aria-label={paused ? 'Bedo’yu Uyandır' : 'Uyku Moduna Al'}
                  style={{ '--bedo-mic': clampedMic }}
                >
                  <div className="bedo-v2-orb-face">
                    <BedoVoiceFace
                      mode={auraMode}
                      micLive={isMicLive && auraMode === 'listening'}
                      mood={roboMood}
                      size={isTop ? 'small' : 'large'}
                      reaction={roboReaction}
                      micLevel={micLevel}
                      showMouth={false}
                      outfit={outfit}
                      seasonalOutfits={seasonalOutfits}
                      countryCode={countryCode}
                      blinkingEnabled={blinkingEnabled}
                      active={documentVisible}
                    />
                  </div>
                </motion.button>
              </motion.div>

              <motion.div layout="position" transition={LAYOUT_SPRING} className={`bedo-v2-orb-info ${isTop ? 'is-top' : ''}`}>
                {isTop && (
                  <div className="bedo-v2-title-group">
                    <span className="bedo-v2-brand">Bedo</span>
                  </div>
                )}
                <div className={`bedo-v2-status-row ${isTop ? 'is-top' : ''}`}>
                  {showInitStage ? (
                    <BedoProgress stage={initStageInfo} active={documentVisible}>
                      {initStageInfo?.label}
                    </BedoProgress>
                  ) : !isTop && auraMode !== 'sleeping' ? (
                    <BedoReadyStatusLine
                      statusText={statusText}
                      statusTone={statusTone}
                      langCode={langCode}
                      running={running}
                      effectiveMicMuted={effectiveMicMuted}
                      isMicLive={isMicLive}
                      micLevel={clampedMic}
                      onUnmuteMic={() => {
                        if (systemMicMuted || muted) onToggleMute?.();
                      }}
                    />
                  ) : (
                    <>
                      {auraMode !== 'sleeping' && (
                        <div className={`bedo-v2-orb-meta is-${statusTone}`}>
                          <AnimatePresence mode="wait">
                            <motion.span
                              key={statusText}
                              className="bedo-v2-state-label"
                              initial={{ opacity: 0, y: 4, filter: 'blur(3px)' }}
                              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                              exit={{ opacity: 0, y: -4, filter: 'blur(3px)' }}
                              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                            >
                              {statusText}
                            </motion.span>
                          </AnimatePresence>
                        </div>
                      )}
                      {isTop && !webcamActive && (
                        <BedoTopStateWave
                          auraMode={auraMode}
                          isMicLive={isMicLive}
                          micLevel={clampedMic}
                          documentVisible={documentVisible}
                        />
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            </motion.div>

            {/* Sağ Üst Kontroller (Üst modda flex hizalı, merkez modda sağ üstte) */}
            <div className={`bedo-v2-controls-anchor ${isTop ? 'is-top' : 'is-centered'}`}>
              <div className="bedo-v2-controls">
                {reply && (
                  <>
                    <button
                      type="button"
                      className="bedo-v2-ctrl-btn"
                      onClick={handleCopy}
                      aria-label="Yanıtı Kopyala"
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                    <button
                      type="button"
                      className="bedo-v2-ctrl-btn"
                      onClick={onClearReply}
                      aria-label={langCode === 'tr' ? 'Yeni Sohbet' : 'New Chat'}
                      title={langCode === 'tr' ? 'Yeni Sohbet' : 'New Chat'}
                    >
                      <X size={13} />
                    </button>
                    <span className="bedo-v2-ctrl-divider" aria-hidden="true" />
                  </>
                )}
                <button
                  type="button"
                  className="bedo-v2-ctrl-btn"
                  onClick={onStartBuddy}
                  title="Bedo Buddy — Ekrandan Sor"
                  aria-label="Bedo Buddy — Ekrandan Sor"
                >
                  <Scan size={13} />
                </button>
                {activeProvider === 'gemini' && <button
                  type="button"
                  className={`bedo-v2-ctrl-btn ${webcamActive ? 'is-active' : ''}`}
                  onClick={onToggleWebcam}
                  aria-label={webcamActive ? 'Kamerayı Kapat' : 'Kamerayı Aç'}
                >
                  {webcamActive ? <Video size={13} /> : <VideoOff size={13} />}
                </button>}
                <BedoVolumePopover
                  speakerVolume={speakerVolume}
                  speakerMuted={speakerMuted}
                  langCode={langCode}
                  onSpeakerVolumeChange={onSpeakerVolumeChange}
                  onToggleSpeakerMute={onToggleSpeakerMute}
                />
                <button
                  type="button"
                  className={`bedo-v2-ctrl-btn ${effectiveMicMuted ? 'is-danger' : !paused ? 'is-live' : ''}`}
                  onClick={() => {
                    if (systemMicMuted || muted) {
                      onToggleMute?.();
                      if (paused) onTogglePause?.();
                    } else if (paused) {
                      onTogglePause?.();
                    } else {
                      onToggleMute?.();
                    }
                  }}
                  aria-label={
                    systemMicMuted
                      ? 'Sistem Mikrofonunu Aç'
                      : paused
                        ? 'Bedo’yu Uyandır'
                        : muted
                          ? 'Mikrofonu Aç'
                          : 'Mikrofonu Sustur'
                  }
                >
                  {effectiveMicMuted ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
                <button
                  type="button"
                  className={`bedo-v2-ctrl-btn ${!paused ? 'is-active' : ''}`}
                  onClick={onTogglePause}
                  aria-label={paused ? 'Başlat' : 'Uyku Modu'}
                >
                  {paused ? <Play size={12} /> : <Pause size={12} />}
                </button>
              </div>
            </div>
          </div>

          {webcamActive && (
            <CameraPreview frame={webcamFrame} langCode={langCode} onClose={onToggleWebcam} active={documentVisible} />
          )}
          <AnimatePresence>
            {isTop && (reply || userTranscript || isThinking || researchState?.phase) && (
              <BedoConversation
                key="conversation"
                {...{ langCode, userTranscript, sendSeq, reply, isThinking, researchState,
                  isStreaming, replyScrollRef, autoScrollPinnedRef, documentVisible }}
                micLevel={clampedMic}
                listening={isMicLive && auraMode === 'listening' && !reply && !researchState?.phase}
              />
            )}
          </AnimatePresence>

          {/* Alt Komut Çubuğu (+ Canlı Operator Şeridi + Bedo Buddy Önizleme) */}
          <div className={`bedo-v2-composer ${isTop ? 'is-top' : 'is-centered'}`}>
            {operatorBusy && (
              <div className={`bedo-operator-inline-banner ${operatorState?.pendingApproval ? 'is-approval' : ''}`}>
                <span className="bedo-operator-inline-text">
                  {operatorState?.pendingApproval
                    ? (operatorState.pendingApproval.summary || (langCode === 'tr' ? 'Onay bekleniyor' : 'Awaiting approval'))
                    : (operatorState?.stepLabel || operatorState?.goal || (langCode === 'tr' ? 'Ajan görev yürütüyor...' : 'Agent running task...'))}
                </span>
                <div className="bedo-operator-inline-actions">
                  {operatorState?.pendingApproval && (
                    <>
                      <button
                        type="button"
                        className="operator-live-btn is-approve"
                        disabled={resolvingApprovalId === operatorState.pendingApproval.approvalId}
                        onClick={() => {
                          const pending = operatorState.pendingApproval;
                          if (!pending || resolvingApprovalId === pending.approvalId) return;
                          setResolvingApprovalId(pending.approvalId);
                          onOperatorApprove?.(pending);
                        }}
                      >
                        <Check size={11} strokeWidth={2.6} />
                        <span>{langCode === 'tr' ? 'Onayla' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        className="operator-live-btn is-reject"
                        disabled={resolvingApprovalId === operatorState.pendingApproval.approvalId}
                        onClick={() => {
                          const pending = operatorState.pendingApproval;
                          if (!pending || resolvingApprovalId === pending.approvalId) return;
                          setResolvingApprovalId(pending.approvalId);
                          onOperatorReject?.(pending);
                        }}
                      >
                        <X size={11} strokeWidth={2.4} />
                        <span>{langCode === 'tr' ? 'Reddet' : 'Reject'}</span>
                      </button>
                    </>
                  )}
                  {typeof onMinimizeToOperatorPill === 'function' && (
                    <button
                      type="button"
                      className="operator-live-btn is-icon"
                      onClick={onMinimizeToOperatorPill}
                      title={langCode === 'tr' ? 'Üst çubuğa küçült' : 'Minimize to live bar'}
                      aria-label={langCode === 'tr' ? 'Üst çubuğa küçült' : 'Minimize to live bar'}
                    >
                      <Minimize2 size={11} strokeWidth={2.2} />
                    </button>
                  )}
                  {typeof onOperatorStop === 'function' && (
                    <button
                      type="button"
                      className="operator-live-btn is-stop"
                      onClick={() => onOperatorStop('stop_button')}
                      title={langCode === 'tr' ? 'Görevi durdur (Esc)' : 'Stop task (Esc)'}
                      aria-label={langCode === 'tr' ? 'Görevi durdur (Esc)' : 'Stop task (Esc)'}
                    >
                      <Square size={8} fill="currentColor" strokeWidth={1.8} />
                    </button>
                  )}
                </div>
              </div>
            )}
            <AnimatePresence>
              {pendingBuddyImage && (
                <motion.div
                  key="buddy-attachment"
                  className="bedo-v2-buddy-preview"
                  initial={{ opacity: 0, y: 5, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  <img
                    src={pendingBuddyImage}
                    alt={langCode === 'tr' ? 'Seçilen ekran görüntüsü' : 'Captured screen region'}
                    className="bedo-v2-buddy-thumb"
                  />
                  <span className="bedo-v2-buddy-title">
                    {langCode === 'tr' ? 'Ekran görüntüsü' : 'Screenshot'}
                  </span>
                  <button
                    type="button"
                    className="bedo-v2-buddy-remove"
                    onClick={onClearBuddyImage}
                    aria-label={langCode === 'tr' ? 'Görseli kaldır' : 'Remove image'}
                  >
                    <X size={11} strokeWidth={2.4} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div
              layout
              transition={LAYOUT_SPRING}
              className={`bedo-v2-input-bar ${loading || jarvisState === 'THINKING' ? 'is-thinking' : ''} ${launchState ? 'is-launching' : ''} ${isTop ? 'is-top' : 'is-centered'}`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleFileInputChange}
              />
              {typeof onAttachBuddyImage === 'function' && (
                <button
                  type="button"
                  className="bedo-v2-attach-btn"
                  onClick={() => fileInputRef.current?.click?.()}
                  title={
                    langCode === 'tr'
                      ? 'Görsel ekle (veya Ctrl+V ile ekran görüntüsü yapıştır)'
                      : 'Attach image (or paste screenshot with Ctrl+V)'
                  }
                  aria-label={langCode === 'tr' ? 'Görsel ekle' : 'Attach image'}
                >
                  <ImagePlus size={13} strokeWidth={2.1} />
                </button>
              )}
              <div className="bedo-v2-input-wrap">
                <input
                  ref={inputRef}
                  type="text"
                  aria-label={langCode === 'tr' ? 'Mesaj' : 'Message'}
                  placeholder={
                    operatorBusy
                      ? (langCode === 'tr' ? 'Çalışan ajanı yönlendir veya ek talimat yaz...' : 'Steer running agent or add instructions...')
                      : loading
                        ? (langCode === 'tr' ? 'Bedo yanıtlıyor...' : 'Bedo is replying...')
                        : pendingBuddyImage
                          ? (langCode === 'tr' ? 'Görselle ilgili sor veya ajana yaptır...' : 'Ask about this image or tell agent what to do...')
                          : operatorAgentMode
                            ? (langCode === 'tr' ? 'Masaüstü görevi yazın veya görsel yapıştırın...' : 'Describe desktop task or paste screenshot...')
                            : isTextOnlyMode
                              ? activeProvider === 'openai'
                                ? (langCode === 'tr' ? "GPT'ye yaz veya görsel yapıştır..." : 'Ask GPT or paste image...')
                                : (langCode === 'tr' ? "Claude'a yaz veya görsel yapıştır..." : 'Ask Claude or paste image...')
                              : isTop
                                ? (langCode === 'tr' ? "Bedo'ya yaz..." : 'Message Bedo...')
                                : (langCode === 'tr' ? "Bedo'ya konuş, yaz veya görsel yapıştır..." : 'Talk, type, or paste image to Bedo...')
                  }
                  value={question}
                  onPaste={handlePasteScreenshot}
                  onChange={(e) => onQuestionChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent?.isComposing && canSendNow) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                />
                <AnimatePresence>
                  {launchState?.text && (
                    <motion.div
                      key={launchState.id}
                      className="bedo-v2-input-ghost"
                      aria-hidden="true"
                      initial={{ opacity: 0.96, y: 0, scale: 1, filter: 'blur(0px)' }}
                      animate={{ opacity: 0, y: -18, scale: 0.985, filter: 'blur(3px)' }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <span>{launchState.text}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {/* [Bedo Operator] */}
              <OperatorAgentToggle
                enabled={operatorAgentMode}
                busy={operatorBusy}
                t={t}
                onToggle={onToggleOperatorAgentMode}
              />
              {/* [/Bedo Operator] */}
              <motion.button
                type="button"
                className={`bedo-v2-send ${canSendNow ? 'is-ready' : ''} ${launchState ? 'is-launching' : ''}`}
                onClick={handleSend}
                disabled={!canSendNow}
                aria-label="Gönder"
                animate={launchState ? { scale: [1, 0.88, 1.06, 1] } : { scale: 1 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <motion.span
                  key={sendSeq}
                  className="bedo-v2-send-icon"
                  initial={sendSeq > 0 ? { y: 8, opacity: 0 } : false}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                >
                  <ArrowUp size={14} strokeWidth={2.5} />
                </motion.span>
              </motion.button>
            </motion.div>
          </div>
        </div>
      </motion.div>
    </LayoutGroup>
  );
}
