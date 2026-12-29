import React from 'react';
import { Check, ChevronRight, Clock, ExternalLink, Eye, EyeOff, Mic, Power, Volume2 } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import { ProviderSymbol } from './SettingsShared';

export default function AiChatPage({ settings, updateSetting, langCode, t, bedoBusy, setBedoBusy, bedoChatHistory, bedoStatus, setBedoStatus, previewingVoice, setPreviewingVoice, pythonBootstrap, setActivePage, showKeyClaude, setShowKeyClaude, showKeyCodex, setShowKeyCodex, showKeyGemini, setShowKeyGemini, voiceAudioRef, voicePreviewCacheRef, voicePreviewError, setVoicePreviewError }) {
          const voiceOptions = [
            { id: 'Charon', tr: 'Varsayılan • Derin', en: 'Default • Deep' },
            { id: 'Fenrir', tr: 'Net • Güçlü', en: 'Crisp • Strong' },
            { id: 'Puck', tr: 'Dinamik • Genç', en: 'Dynamic • Youthful' },
            { id: 'Aoede', tr: 'Yumuşak • Doğal', en: 'Soft • Natural' },
            { id: 'Kore', tr: 'Sıcak • Sakin', en: 'Warm • Calm' },
            { id: 'Zephyr', tr: 'Hafif • Akıcı', en: 'Light • Fluid' },
          ];
          const bedoIsReady = Boolean(bedoStatus.running && !bedoStatus.paused);
          const isBootstrappingPython = pythonBootstrap.state === 'downloading-python' || pythonBootstrap.state === 'installing-deps';
          const bedoPillLabel = !bedoStatus.available
            ? isBootstrappingPython
              ? (langCode === 'tr' ? 'Arka planda hazırlanıyor…' : 'Preparing runtime…')
              : (langCode === 'tr' ? 'Köprü bulunamadı' : 'Bridge missing')
            : !bedoStatus.running
              ? (langCode === 'tr' ? 'Çevrimdışı' : 'Offline')
              : bedoStatus.paused
                ? (langCode === 'tr' ? 'Uyku Modu' : 'Sleeping')
                : bedoStatus.jarvisState === 'SPEAKING'
                  ? (langCode === 'tr' ? 'Konuşuyor' : 'Speaking')
                  : bedoStatus.jarvisState === 'THINKING'
                    ? (langCode === 'tr' ? 'Düşünüyor' : 'Thinking')
                    : (langCode === 'tr' ? 'Dinliyor' : 'Listening');

          const handleToggleBedoService = async () => {
            if (bedoBusy) return;
            setBedoBusy(true);
            try {
              if (!bedoStatus.running) {
                const res = await window.twocode?.bedoStart?.({
                  startPaused: false,
                  enableWake: settings.bedoEnableWake !== false,
                  enableClap: false,
                });
                if (res?.status) setBedoStatus(res.status);
              } else {
                await window.twocode?.bedoSetPaused?.(!bedoStatus.paused);
              }
            } finally {
              setBedoBusy(false);
            }
          };

          const handleStopBedoService = async () => {
            if (bedoBusy || !bedoStatus.running) return;
            setBedoBusy(true);
            try {
              const res = await window.twocode?.bedoStop?.();
              if (res?.status) setBedoStatus(res.status);
            } finally {
              setBedoBusy(false);
            }
          };

          const pcmBase64ToPlayableUrl = (base64Data, mimeType = '') => {
            const bin = atob(base64Data);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) {
              bytes[i] = bin.charCodeAt(i);
            }
            if (/audio\/(wav|mp3|mpeg|ogg|webm)/i.test(mimeType)) {
              return URL.createObjectURL(new Blob([bytes], { type: mimeType.split(';')[0] }));
            }
            const rateMatch = /rate=(\d+)/i.exec(mimeType);
            const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
            const buffer = new ArrayBuffer(44 + bytes.length);
            const view = new DataView(buffer);
            const writeStr = (offset, str) => {
              for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
            };
            writeStr(0, 'RIFF');
            view.setUint32(4, 36 + bytes.length, true);
            writeStr(8, 'WAVE');
            writeStr(12, 'fmt ');
            view.setUint32(16, 16, true);
            view.setUint16(20, 1, true);
            view.setUint16(22, 1, true);
            view.setUint32(24, sampleRate, true);
            view.setUint32(28, sampleRate * 2, true);
            view.setUint16(32, 2, true);
            view.setUint16(34, 16, true);
            writeStr(36, 'data');
            view.setUint32(40, bytes.length, true);
            new Uint8Array(buffer, 44).set(bytes);
            return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
          };

          const handleSelectBedoVoice = async (voiceId) => {
            updateSetting({ bedoVoice: voiceId });
            setVoicePreviewError('');
            if (voiceAudioRef.current) {
              try {
                voiceAudioRef.current.pause();
                voiceAudioRef.current.currentTime = 0;
              } catch {}
              voiceAudioRef.current = null;
            }
            setPreviewingVoice(voiceId);
            const cacheKey = `${voiceId}:${langCode}`;
            try {
              let audioUrl = voicePreviewCacheRef.current.get(cacheKey);
              if (!audioUrl) {
                const sampleText = langCode === 'tr'
                  ? 'Merhaba, ben Bedo. Senin için buradayım, nasıl yardımcı olabilirim?'
                  : "Hello, I'm Bedo. I'm right here for you, how can I help?";
                const res = await window.twocode?.bedoPreviewVoice?.({
                  voice: voiceId,
                  text: sampleText,
                });
                if (!res?.ok || !res?.data) {
                  setVoicePreviewError(res?.error || (langCode === 'tr' ? 'Ses önizlemesi çalınamadı.' : 'Could not play voice preview.'));
                  setPreviewingVoice('');
                  return;
                }
                audioUrl = pcmBase64ToPlayableUrl(res.data, res.mimeType);
                voicePreviewCacheRef.current.set(cacheKey, audioUrl);
              }
              const audio = new Audio(audioUrl);
              voiceAudioRef.current = audio;
              audio.onended = () => {
                setPreviewingVoice((curr) => (curr === voiceId ? '' : curr));
              };
              audio.onerror = () => {
                setPreviewingVoice((curr) => (curr === voiceId ? '' : curr));
              };
              await audio.play();
            } catch (err) {
              setVoicePreviewError(err?.message || (langCode === 'tr' ? 'Ses oynatılamadı.' : 'Audio playback failed.'));
              setPreviewingVoice('');
            }
          };

          return (
            <div className="settings-page-body ai-lg-page">
              {/* Liquid Glass Hero */}
              <section className="ai-lg-hero">
                <div className="ai-lg-hero-glow" aria-hidden="true" />
                <div className="ai-lg-hero-copy">
                  <span className="ai-lg-eyebrow">
                    {langCode === 'tr' ? 'BEDO & YAPAY ZEKA' : 'BEDO & AI'}
                  </span>
                  <h2>
                    {langCode === 'tr' ? 'Sesli Asistan' : 'Voice Assistant'}{' '}
                    <span>{langCode === 'tr' ? '& API Motoru' : '& AI Engine'}</span>
                  </h2>
                  <p>
                    {langCode === 'tr'
                      ? 'Bedo’nun ses karakterini, uyandırma davranışını ve yapay zeka API anahtarlarını buradan yönetin.'
                      : 'Manage Bedo’s voice persona, wake behavior, and AI API keys from one place.'}
                  </p>
                </div>
                <div className="ai-lg-hero-action">
                  <span className={`ai-lg-status-pill ${bedoIsReady ? 'is-active' : bedoStatus.running ? 'is-standby' : ''}`}>
                    {bedoPillLabel}
                  </span>
                  <div className="ai-lg-hero-btns">
                    <button
                      type="button"
                      className="agents-lg-connect-btn"
                      disabled={bedoBusy || !bedoStatus.available}
                      onClick={handleToggleBedoService}
                    >
                      <Mic size={14} />
                      <span>
                        {!bedoStatus.running
                          ? (langCode === 'tr' ? 'Bedo’yu Başlat' : 'Start Bedo')
                          : bedoStatus.paused
                            ? (langCode === 'tr' ? 'Uyandır' : 'Wake Up')
                            : (langCode === 'tr' ? 'Uyku Moduna Al' : 'Put to Sleep')}
                      </span>
                    </button>
                    {bedoStatus.running && (
                      <button
                        type="button"
                        className="ai-lg-icon-btn"
                        disabled={bedoBusy}
                        onClick={handleStopBedoService}
                        title={langCode === 'tr' ? 'Servisi Durdur' : 'Stop Service'}
                      >
                        <Power size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Bedo Voice Persona */}
              <section className="ai-lg-card">
                <div className="ai-lg-card-head">
                  <div className="row-left-with-icon">
                    <span className="ai-lg-icon-badge violet">
                      <Volume2 size={17} />
                    </span>
                    <div className="row-text-col">
                      <strong>{langCode === 'tr' ? 'Bedo Ses Karakteri' : 'Bedo Voice Persona'}</strong>
                      <span>
                        {langCode === 'tr'
                          ? 'Sesli yanıt verirken kullanılacak ton (değişince otomatik yeniden bağlanır)'
                          : 'Voice tone used for spoken replies (reconnects automatically on change)'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="ai-lg-voice-grid">
                  {voiceOptions.map((voice) => {
                    const active = (settings.bedoVoice || 'Charon') === voice.id;
                    const isPreviewing = previewingVoice === voice.id;
                    return (
                      <button
                        key={voice.id}
                        type="button"
                        className={`ai-lg-voice-btn ${active ? 'is-active' : ''} ${isPreviewing ? 'is-previewing' : ''}`}
                        onClick={() => handleSelectBedoVoice(voice.id)}
                      >
                        <div className="ai-lg-voice-top">
                          <strong>{voice.id}</strong>
                          {isPreviewing ? (
                            <span className="ai-lg-voice-check is-speaking" title={langCode === 'tr' ? 'Örnek cümle okunuyor...' : 'Playing sample...'}>
                              <Volume2 size={11} strokeWidth={2.4} />
                            </span>
                          ) : active ? (
                            <span className="ai-lg-voice-check">
                              <Check size={11} strokeWidth={2.6} />
                            </span>
                          ) : null}
                        </div>
                        <span>{langCode === 'tr' ? voice.tr : voice.en}</span>
                      </button>
                    );
                  })}
                </div>
                {voicePreviewError && (
                  <div className="ai-lg-voice-error">{voicePreviewError}</div>
                )}
              </section>

              {/* Behavior & Missing Settings */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Sesle Uyandırma (“Bedo”)' : 'Wake Word (“Bedo”)'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Arka planda “Bedo” kelimesini dinler ve seslendiğinizde adayı otomatik açar. Bellek kullanımını artırabilir.'
                        : 'Listens for “Bedo” in the background and opens the island when called. May increase memory usage.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.bedoEnableWake !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ bedoEnableWake: settings.bedoEnableWake === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Konuşurken Medyayı Duraklat' : 'Pause Media When Listening'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Bedo uyandığında çalan müzik veya videoyu duraklatır, uyuduğunda devam ettirir.'
                        : 'Pauses playing music or video when Bedo wakes up and resumes when it sleeps.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.bedoPauseMedia !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ bedoPauseMedia: settings.bedoPauseMedia === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Açılışta Bedo’yu Hazır Beklet' : 'Auto-Start Bedo on Launch'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Bedo açıldığında ses servisini uyku modunda hazır başlatır.'
                        : 'Starts the Bedo voice service in standby automatically when Bedo launches.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.bedoAutoStart !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ bedoAutoStart: settings.bedoAutoStart === false })}
                  >
                    <i />
                  </button>
                </div>
              </section>

              {/* API Keys (All working & editable) */}
              <section className="ai-lg-card">
                {/* 1. Google Gemini */}
                <div className="settings-row align-top">
                  <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                    <span className="ai-badge-icon lg gemini">
                      <RealAppIcon sc={{ id: 'settings-api-gemini', type: 'gemini' }} size={22} />
                    </span>
                    <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                      <strong>Google Gemini API</strong>
                      <span>
                        {langCode === 'tr'
                          ? 'Bedo sesli asistanı ve Gemini sohbeti için birincil motor.'
                          : 'Primary engine for Bedo voice assistant and Gemini chat.'}
                      </span>
                      <div className="ai-api-key-box">
                        <button
                          type="button"
                          className="ai-get-key-btn"
                          onClick={() => window.twocode?.openExternal?.('https://aistudio.google.com/app/apikey')}
                        >
                          <ExternalLink size={12} />
                          <span>{langCode === 'tr' ? 'API Anahtarı Al' : 'Get API Key'}</span>
                        </button>
                        <div className="ai-api-key-input-wrap">
                          <input
                            type={showKeyGemini ? 'text' : 'password'}
                            className="ai-api-key-input"
                            placeholder="AIzaSy..."
                            value={settings.geminiApiKey || ''}
                            onChange={(e) => updateSetting({ geminiApiKey: e.target.value.trim() })}
                          />
                          <button
                            type="button"
                            className="ai-api-key-eye-btn"
                            onClick={() => setShowKeyGemini(!showKeyGemini)}
                            title={showKeyGemini ? (langCode === 'tr' ? 'Gizle' : 'Hide') : (langCode === 'tr' ? 'Göster' : 'Show')}
                          >
                            {showKeyGemini ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                        {settings.geminiApiKey ? (
                          <span className="key-saved-pill">{langCode === 'tr' ? '✓ Kaydedildi' : '✓ Saved'}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="row-right-group">
                    <span className={`status-badge ${settings.geminiApiKey ? 'green' : 'amber'}`}>
                      {settings.geminiApiKey ? (langCode === 'tr' ? 'Kayıtlı' : 'Saved') : (langCode === 'tr' ? 'Gerekli' : 'Required')}
                    </span>
                    <button
                      type="button"
                      className={`settings-switch ${settings.geminiEnabled !== false ? 'on' : ''}`}
                      onClick={() => updateSetting({ geminiEnabled: settings.geminiEnabled === false })}
                    >
                      <i />
                    </button>
                  </div>
                </div>

                {/* 2. Anthropic Claude */}
                <div className="settings-row align-top">
                  <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                    <span className="ai-badge-icon lg claude">
                      <ProviderSymbol provider="claude" size={22} />
                    </span>
                    <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                      <strong>Anthropic Claude API</strong>
                      <span>
                        {langCode === 'tr'
                          ? 'İsteğe bağlı — Bedo’ya bağlı Claude destekli araç ve yanıtlar için.'
                          : 'Optional — for Claude-backed tools and replies inside Bedo.'}
                      </span>
                      <div className="ai-api-key-box">
                        <button
                          type="button"
                          className="ai-get-key-btn"
                          onClick={() => window.twocode?.openExternal?.('https://console.anthropic.com/settings/keys')}
                        >
                          <ExternalLink size={12} />
                          <span>{langCode === 'tr' ? 'API Anahtarı Al' : 'Get API Key'}</span>
                        </button>
                        <div className="ai-api-key-input-wrap">
                          <input
                            type={showKeyClaude ? 'text' : 'password'}
                            className="ai-api-key-input"
                            placeholder="sk-ant-api03-..."
                            value={settings.claudeApiKey || ''}
                            onChange={(e) => updateSetting({ claudeApiKey: e.target.value.trim() })}
                          />
                          <button
                            type="button"
                            className="ai-api-key-eye-btn"
                            onClick={() => setShowKeyClaude(!showKeyClaude)}
                            title={showKeyClaude ? (langCode === 'tr' ? 'Gizle' : 'Hide') : (langCode === 'tr' ? 'Göster' : 'Show')}
                          >
                            {showKeyClaude ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                        {settings.claudeApiKey ? (
                          <span className="key-saved-pill">{langCode === 'tr' ? '✓ Kaydedildi' : '✓ Saved'}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="row-right-group">
                    <span className={`status-badge ${settings.claudeApiKey ? 'green' : ''}`}>
                      {settings.claudeApiKey ? (langCode === 'tr' ? 'Kayıtlı' : 'Saved') : (langCode === 'tr' ? 'İsteğe bağlı' : 'Optional')}
                    </span>
                    <button
                      type="button"
                      className={`settings-switch ${settings.claudeEnabled ? 'on' : ''}`}
                      onClick={() => updateSetting({ claudeEnabled: !settings.claudeEnabled })}
                    >
                      <i />
                    </button>
                  </div>
                </div>

                {/* 3. OpenAI / Codex */}
                <div className="settings-row align-top no-border">
                  <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                    <span className="ai-badge-icon lg codex">
                      <ProviderSymbol provider="codex" size={22} />
                    </span>
                    <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                      <strong>OpenAI API</strong>
                      <span>
                        {langCode === 'tr'
                          ? 'İsteğe bağlı — Bedo’ya bağlı OpenAI destekli araç ve yanıtlar için.'
                          : 'Optional — for OpenAI-backed tools and replies inside Bedo.'}
                      </span>
                      <div className="ai-api-key-box">
                        <button
                          type="button"
                          className="ai-get-key-btn"
                          onClick={() => window.twocode?.openExternal?.('https://platform.openai.com/api-keys')}
                        >
                          <ExternalLink size={12} />
                          <span>{langCode === 'tr' ? 'API Anahtarı Al' : 'Get API Key'}</span>
                        </button>
                        <div className="ai-api-key-input-wrap">
                          <input
                            type={showKeyCodex ? 'text' : 'password'}
                            className="ai-api-key-input"
                            placeholder="sk-proj-..."
                            value={settings.codexApiKey || ''}
                            onChange={(e) => updateSetting({ codexApiKey: e.target.value.trim() })}
                          />
                          <button
                            type="button"
                            className="ai-api-key-eye-btn"
                            onClick={() => setShowKeyCodex(!showKeyCodex)}
                            title={showKeyCodex ? (langCode === 'tr' ? 'Gizle' : 'Hide') : (langCode === 'tr' ? 'Göster' : 'Show')}
                          >
                            {showKeyCodex ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                        {settings.codexApiKey ? (
                          <span className="key-saved-pill">{langCode === 'tr' ? '✓ Kaydedildi' : '✓ Saved'}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="row-right-group">
                    <span className={`status-badge ${settings.codexApiKey ? 'green' : ''}`}>
                      {settings.codexApiKey ? (langCode === 'tr' ? 'Kayıtlı' : 'Saved') : (langCode === 'tr' ? 'İsteğe bağlı' : 'Optional')}
                    </span>
                    <button
                      type="button"
                      className={`settings-switch ${settings.codexEnabled ? 'on' : ''}`}
                      onClick={() => updateSetting({ codexEnabled: !settings.codexEnabled })}
                    >
                      <i />
                    </button>
                  </div>
                </div>
              </section>

              {/* Quick Jump to Bedo Chat History */}
              <section className="ai-lg-card">
                <button
                  type="button"
                  className="chat-lg-jump-row"
                  onClick={() => setActivePage('bedochat')}
                >
                  <div className="row-left-with-icon">
                    <span className="ai-lg-icon-badge sky">
                      <Clock size={16} />
                    </span>
                    <div className="row-text-col">
                      <strong>{langCode === 'tr' ? 'Bedo Sohbet Geçmişi' : 'Bedo Chat History'}</strong>
                      <span>
                        {langCode === 'tr'
                          ? `${bedoChatHistory.length} kayıtlı sohbet — yazılı, sesli ve ekran analizlerini görüntüle`
                          : `${bedoChatHistory.length} saved conversations — browse text, voice, and screen chats`}
                      </span>
                    </div>
                  </div>
                  <ChevronRight size={16} />
                </button>
              </section>
            </div>
          );
}
