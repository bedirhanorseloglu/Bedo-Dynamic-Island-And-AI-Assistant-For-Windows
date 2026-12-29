import React from 'react';
import { motion } from 'motion/react';
import { Bell, Bot, Check, ExternalLink, Eye, EyeOff, Link2, Monitor, Plug, RefreshCw } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import { ProviderSymbol } from './SettingsShared';

export default function ConnectionsPage({ settings, updateSetting, langCode, t, accountEmail, setAccountEmail, isConnectingGoogle, setIsConnectingGoogle, agentIntegration, agentIntegrationBusy, agentIntegrationMessage, aiHistory, recentAgentJobs, chooseAntigravityIde, connectAgentTools, keyVerify, setKeyVerify, verifyProviderKey, showKeyClaude, setShowKeyClaude, showKeyCodex, setShowKeyCodex, showKeyGemini, setShowKeyGemini }) {
  return (
          <div className="settings-page-body agents-lg-page">
            <motion.section
              className="agents-lg-hero"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            >
              <div className="agents-lg-hero-glow" aria-hidden="true" />
              <div className="agents-lg-hero-copy">
                <span className="agents-lg-eyebrow">{langCode === 'tr' ? 'YEREL AJAN MASANIZ' : 'YOUR LOCAL AGENT DESK'}</span>
                <h2>{langCode === 'tr' ? (<>Tüm ajanların,<br /><span>tek sessiz sinyal.</span></>) : (<>All your agents,<br /><span>one quiet signal.</span></>)}</h2>
                <p>{langCode === 'tr' ? 'Codex, Antigravity veya Claude Code düşünmeye başladığında ve yanıtı hazır olduğunda görün. Etkinlik bu PC’de kalır ve Ada’da görünür.' : 'See when Codex, Antigravity, or Claude Code starts thinking and when its answer is ready. Activity stays on this PC and appears in the Island.'}</p>
              </div>
              <div className="agents-lg-hero-action">
                <span className={`agents-lg-bridge-pill ${agentIntegration.codexConnected || agentIntegration.antigravityConnected || agentIntegration.claudeConnected ? 'is-ready' : ''}`}>
                  {agentIntegration.codexConnected || agentIntegration.antigravityConnected || agentIntegration.claudeConnected ? <Check size={12} strokeWidth={2.5} /> : <Plug size={12} />}
                  {agentIntegration.codexConnected || agentIntegration.antigravityConnected || agentIntegration.claudeConnected ? (langCode === 'tr' ? 'Köprü hazır' : 'Bridge ready') : (langCode === 'tr' ? 'Köprü bağlı değil' : 'Bridge not connected')}
                </span>
                <button type="button" className="agents-lg-connect-btn" onClick={connectAgentTools} disabled={agentIntegrationBusy}>
                  {agentIntegrationBusy ? <RefreshCw size={14} className="agent-spin-icon" /> : <Link2 size={14} />}
                  {agentIntegrationBusy ? (langCode === 'tr' ? 'Bağlanıyor…' : 'Connecting…') : (agentIntegration.codexConnected || agentIntegration.antigravityConnected || agentIntegration.claudeConnected) ? (langCode === 'tr' ? 'Kurulumu yenile' : 'Refresh setup') : (langCode === 'tr' ? 'Ajanları bağla' : 'Connect agents')}
                </button>
              </div>
            </motion.section>

            {agentIntegrationMessage && (
              <div className={`agent-integration-message ${/could not|not responding|yanıt vermiyor|bulunamad|kurulamad|başarısız|no installed/i.test(agentIntegrationMessage) ? 'error' : 'success'}`} role="status">
                {agentIntegrationMessage}
              </div>
            )}

            <div className="agents-lg-stats">
              <div className="home-lg-stat-card">
                <div className="stat-icon-sq blue">
                  <Link2 size={15} />
                </div>
                <div className="home-lg-stat-meta">
                  <strong>{Number(Boolean(agentIntegration.codexConnected)) + Number(Boolean(agentIntegration.antigravityConnected)) + Number(Boolean(agentIntegration.claudeConnected))}<small> / 3</small></strong>
                  <span>{langCode === 'tr' ? 'kanca kurulu' : 'hooks installed'}</span>
                </div>
              </div>

              <div className="home-lg-stat-card">
                <div className="stat-icon-sq green">
                  <Check size={16} strokeWidth={2.5} />
                </div>
                <div className="home-lg-stat-meta">
                  <strong>{aiHistory.jobsToday || 0}</strong>
                  <span>{langCode === 'tr' ? 'bugünkü görev' : 'tasks today'}</span>
                </div>
              </div>

              <div className="home-lg-stat-card">
                <div className="stat-icon-sq pink">
                  <Bell size={15} />
                </div>
                <div className="home-lg-stat-meta">
                  <strong className="agents-lg-stat-text">{recentAgentJobs.length ? recentAgentJobs[0].agent : t('common.ready')}</strong>
                  <span>{recentAgentJobs.length ? (langCode === 'tr' ? `son aktif — ${recentAgentJobs[0].time}` : `last active — ${recentAgentJobs[0].time}`) : (langCode === 'tr' ? 'etkinlik bekleniyor' : 'waiting for activity')}</span>
                </div>
              </div>
            </div>

            <div className="agents-lg-grid">
              <section className="agents-lg-card">
                <div className="agents-lg-card-head">
                  <span className="ai-badge-icon lg codex"><ProviderSymbol provider="codex" size={20} /></span>
                  <div className="agents-lg-card-title">
                    <strong>Codex</strong>
                    <span>App / CLI / VS Code</span>
                  </div>
                  <span className={`agents-lg-status-pill ${agentIntegration.codexConnected ? 'is-ready' : ''}`}>
                    {agentIntegration.codexConnected && <Check size={11} strokeWidth={2.5} />}
                    {agentIntegration.codexConnected
                      ? (langCode === 'tr' ? 'Kanca hazır' : 'Hook ready')
                      : agentIntegration.codexInstalled
                        ? (langCode === 'tr' ? 'Bağlı değil' : 'Not connected')
                        : (langCode === 'tr' ? 'Kurulu değil' : 'Not installed')}
                  </span>
                </div>
                <p className="agents-lg-card-desc">
                  {langCode === 'tr' ? 'Codex başladığında ve yanıt verdiğinde Ada’dan sinyal alın.' : 'Get an Island signal when Codex starts and replies.'}
                </p>
                <div className="agents-lg-card-detail">
                  <span>{langCode === 'tr' ? 'Yerel kanca' : 'Local hook'}</span>
                  <code>
                    {agentIntegration.codexConnected
                      ? (langCode === 'tr' ? 'Kuruldu — Codex’i yeniden başlatın' : 'Installed — restart Codex')
                      : agentIntegration.codexInstalled
                        ? '~/.codex/hooks.json'
                        : (langCode === 'tr' ? 'Bu PC’de Codex bulunamadı' : 'Codex not found on this PC')}
                  </code>
                </div>
              </section>

              <section className="agents-lg-card">
                <div className="agents-lg-card-head">
                  <span className="ai-badge-icon lg antigravity"><ProviderSymbol provider="antigravity" size={20} /></span>
                  <div className="agents-lg-card-title">
                    <strong>Antigravity</strong>
                    <span>{langCode === 'tr' ? 'Uygulama / Bağımsız IDE' : 'App / Standalone IDE'}</span>
                  </div>
                  <span className={`agents-lg-status-pill ${agentIntegration.antigravityConnected ? 'is-ready' : ''}`}>
                    {agentIntegration.antigravityConnected && <Check size={11} strokeWidth={2.5} />}
                    {agentIntegration.antigravityConnected
                      ? (langCode === 'tr' ? 'Kanca hazır' : 'Hook ready')
                      : agentIntegration.antigravityInstalled
                        ? (langCode === 'tr' ? 'Bağlı değil' : 'Not connected')
                        : (langCode === 'tr' ? 'Kurulu değil' : 'Not installed')}
                  </span>
                </div>
                <p className="agents-lg-card-desc">
                  {langCode === 'tr' ? 'Uygulama ve IDE’deki düşünme ve tamamlanan yanıtları takip edin.' : 'Follow thinking and finished replies in the app and IDE.'}
                </p>
                <div className="agents-lg-card-detail">
                  <span>{langCode === 'tr' ? 'Genel kanca' : 'Global hook'}</span>
                  <code>
                    {agentIntegration.antigravityConnected
                      ? (langCode === 'tr' ? 'Kuruldu — Antigravity’yi yeniden başlatın' : 'Installed — restart Antigravity')
                      : agentIntegration.antigravityInstalled
                        ? '~/.gemini/config/hooks.json'
                        : (langCode === 'tr' ? 'Bu PC’de Antigravity bulunamadı' : 'Antigravity not found on this PC')}
                  </code>
                </div>
                <div className="agents-lg-card-actions">
                  <button type="button" className="agents-lg-btn-primary" onClick={chooseAntigravityIde}>
                    <Monitor size={13} /> {agentIntegration.antigravityIdePath ? (langCode === 'tr' ? 'IDE’yi değiştir' : 'Change IDE') : (langCode === 'tr' ? 'IDE’yi bul' : 'Locate IDE')}
                  </button>
                  {agentIntegration.antigravityIdePath && (
                    <button type="button" className="agents-lg-btn-ghost" onClick={() => window.twocode?.openApp?.({ type: 'native-app', path: agentIntegration.antigravityIdePath })}>
                      <ExternalLink size={13} /> {langCode === 'tr' ? 'IDE’yi aç' : 'Open IDE'}
                    </button>
                  )}
                </div>
              </section>

              <section className="agents-lg-card">
                <div className="agents-lg-card-head">
                  <span className="ai-badge-icon lg claude"><ProviderSymbol provider="claude" size={20} /></span>
                  <div className="agents-lg-card-title">
                    <strong>Claude Code</strong>
                    <span>CLI / Terminal / IDE</span>
                  </div>
                  <span className={`agents-lg-status-pill ${agentIntegration.claudeConnected ? 'is-ready' : ''}`}>
                    {agentIntegration.claudeConnected && <Check size={11} strokeWidth={2.5} />}
                    {agentIntegration.claudeConnected
                      ? (langCode === 'tr' ? 'Kanca hazır' : 'Hook ready')
                      : agentIntegration.claudeInstalled
                        ? (langCode === 'tr' ? 'Bağlı değil' : 'Not connected')
                        : (langCode === 'tr' ? 'Kurulu değil' : 'Not installed')}
                  </span>
                </div>
                <p className="agents-lg-card-desc">
                  {langCode === 'tr' ? 'Claude Code düşünmeye başladığında ve yanıt verdiğinde Ada’dan anında haberdar olun.' : 'Get an instant Island signal when Claude Code starts thinking and replies.'}
                </p>
                <div className="agents-lg-card-detail">
                  <span>{langCode === 'tr' ? 'Yerel kanca' : 'Local hook'}</span>
                  <code>
                    {agentIntegration.claudeConnected
                      ? (langCode === 'tr' ? 'Kuruldu — Claude Code’u yeniden başlatın' : 'Installed — restart Claude Code')
                      : agentIntegration.claudeInstalled
                        ? '~/.claude/settings.json'
                        : (langCode === 'tr' ? 'Bu PC’de Claude Code bulunamadı' : 'Claude Code not found on this PC')}
                  </code>
                </div>
              </section>
            </div>

            <div className="agents-lg-footnote">
              <RefreshCw size={12} /> {langCode === 'tr' ? 'Mevcut kanca ayarları korunur. Codex yeni kancayı bir kez incelemenizi ister.' : 'Existing hook settings are preserved. Codex asks you to review the new hook once.'}
            </div>

            <section className="home-lg-glass-card agents-lg-activity">
              <div className="agents-lg-activity-head">
                <div>
                  <span className="agents-lg-eyebrow">{langCode === 'tr' ? 'CANLI ETKİNLİK' : 'LIVE ACTIVITY'}</span>
                  <strong>{langCode === 'tr' ? 'Son ajan çalışmaları' : 'Recent agent work'}</strong>
                </div>
                <span className="home-lg-done-pill">{langCode === 'tr' ? `${recentAgentJobs.length} kayıt` : `${recentAgentJobs.length} recent`}</span>
              </div>
              {recentAgentJobs.length ? (
                <div className="home-lg-activity-list">
                  {recentAgentJobs.slice(0, 4).map((job, index) => {
                    const antigravityJob = (job.agent || '').toLowerCase().includes('antigravity');
                    const providerKey = antigravityJob ? 'antigravity' : 'codex';
                    return (
                      <button
                        type="button"
                        className="home-lg-activity-row"
                        key={job.id || `${job.time}-${index}`}
                        onClick={() => window.twocode?.focusAgentWindow?.({
                          agent: job.agent || 'Agent',
                          file: job.file || '',
                          title: job.title || '',
                          conversationId: job.conversationId || job.threadId || '',
                        })}
                      >
                        <span className={`ai-badge-icon ${providerKey}`}>
                          <ProviderSymbol provider={providerKey} size={14} />
                        </span>
                        <div className="home-lg-activity-center">
                          <strong>{job.title}</strong>
                          <span>{job.agent || 'Agent'} — {job.time || (langCode === 'tr' ? 'Yakın zamanda' : 'Recently')}</span>
                        </div>
                        <span className="home-lg-done-pill">{t('common.done')}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="agent-activity-empty">
                  <span><Bot size={16} /></span>
                  <div>
                    <strong>{langCode === 'tr' ? 'Henüz ajan etkinliği yok' : 'No agent activity yet'}</strong>
                    <small>{langCode === 'tr' ? 'Bir ajan bağladığınızda tamamlanan görevleri burada görünür.' : 'Connect an agent and its finished tasks will show up here.'}</small>
                  </div>
                </div>
              )}
            </section>

            {/* Google hesabı (BAĞLI HESAPLAR) geçici olarak yorum satırına alındı
            <span className="section-eyebrow">{langCode === 'tr' ? 'BAĞLI HESAPLAR' : 'LINKED'}</span>
            <div className="home-lg-glass-card settings-card">
              <div className="settings-row">
                <div className="row-left-with-icon">
                  <span className="google-g-circle">
                    <svg width="20" height="20" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                    </svg>
                  </span>
                  <div className="row-text-col">
                    <strong>
                      {settings.googleConnected ? settings.googleEmail : 'Google'}
                    </strong>
                    <span>
                      {settings.googleConnected ? (langCode === 'tr' ? 'Google hesabı · Bağlı' : 'Google account · Connected') : (langCode === 'tr' ? 'Takvim ve Gmail' : 'Calendar and Gmail')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="dark-pill-btn"
                  disabled={isConnectingGoogle}
                  onClick={async () => {
                    if (settings.googleConnected) {
                      await window.twocode?.disconnectGoogle?.();
                      updateSetting({ googleConnected: false, googleEmail: '' });
                    } else {
                      setIsConnectingGoogle(true);
                      try {
                        const res = await window.twocode?.connectGoogle?.();
                        if (res?.connected && res?.account) {
                          updateSetting({ googleConnected: true, googleEmail: res.account });
                        }
                      } catch (err) {
                        console.error('Google connect error:', err);
                      } finally {
                        setIsConnectingGoogle(false);
                      }
                    }
                  }}
                >
                  {settings.googleConnected
                    ? (langCode === 'tr' ? 'Bağlantıyı kes' : 'Disconnect')
                    : isConnectingGoogle
                    ? (langCode === 'tr' ? 'Bağlanıyor...' : 'Connecting...')
                    : (langCode === 'tr' ? 'Bağla' : 'Connect')}
                </button>
              </div>

              {!settings.googleConnected && (
                <div className="settings-row google-link-input-row" style={{ paddingTop: 0, paddingBottom: 14 }}>
                  <input
                    type="email"
                    className="settings-input full google-email-field"
                    placeholder="example@gmail.com"
                    value={accountEmail}
                    onChange={(e) => setAccountEmail(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter' && accountEmail.trim()) {
                        setIsConnectingGoogle(true);
                        try {
                          const res = await window.twocode?.connectGoogle?.({ email: accountEmail.trim() });
                          if (res?.connected && res?.account) {
                            updateSetting({ googleConnected: true, googleEmail: res.account });
                            setAccountEmail('');
                          }
                        } catch (err) {
                          console.error(err);
                        } finally {
                          setIsConnectingGoogle(false);
                        }
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="link-account-blue-btn"
                    disabled={isConnectingGoogle || !accountEmail.trim()}
                    onClick={async () => {
                      if (!accountEmail.trim()) return;
                      setIsConnectingGoogle(true);
                      try {
                        const res = await window.twocode?.connectGoogle?.({ email: accountEmail.trim() });
                        if (res?.connected && res?.account) {
                          updateSetting({ googleConnected: true, googleEmail: res.account });
                          setAccountEmail('');
                        }
                      } catch (err) {
                        console.error(err);
                      } finally {
                        setIsConnectingGoogle(false);
                      }
                    }}
                  >
                    {isConnectingGoogle ? (langCode === 'tr' ? 'Bağlanıyor...' : 'Linking...') : (langCode === 'tr' ? 'Hesabı bağla' : 'Link account')}
                  </button>
                </div>
              )}

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Takvim' : 'Calendar'}</strong>
                  <span>{langCode === 'tr' ? 'Etkinlikleri gör ve ekle' : 'See and add events'}</span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.calEnabled ? 'on' : ''}`}
                  onClick={() => updateSetting({ calEnabled: !settings.calEnabled })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Yeni posta' : 'New mail'}</strong>
                  <span>{langCode === 'tr' ? 'Yalnızca kaç adet olduğu. Kimden veya ne olduğu değil' : 'Only how many. Not who, and not what'}</span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.newMailEnabled ? 'on' : ''}`}
                  onClick={() => updateSetting({ newMailEnabled: !settings.newMailEnabled })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Dosya postala' : 'Mail a file'}</strong>
                  <span>{langCode === 'tr' ? 'Yalnızca Gönder’e bastığınızda' : 'Only when you press Send'}</span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.mailFileEnabled ? 'on' : ''}`}
                  onClick={() => updateSetting({ mailFileEnabled: !settings.mailFileEnabled })}
                >
                  <i />
                </button>
              </div>
            </div>
            */}

            <span className="section-eyebrow" style={{ marginTop: 22 }}>
              {langCode === 'tr' ? 'KODLAMA YAPAY ZEKASI' : 'CODING AI'}
            </span>
            <div className="settings-card">
              {/* 1. Claude Code */}
              <div className="settings-row align-top">
                <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                  <span className="ai-badge-icon lg claude">
                    <ProviderSymbol provider="claude" size={22} />
                  </span>
                  <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                    <strong>Claude Code</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Terminalde, VS Code’da ve Claude uygulamasının Code sekmesinde Claude Code’u takip eder. Aşağıdaki API anahtarı Bedo sohbeti içindir; izleme için gerekmez.'
                        : 'Follows Claude Code in the terminal, in VS Code and in the Code tab of the Claude app. The API key below is for Bedo chat; it is not needed for monitoring.'}
                    </span>
                    <em className="amber-notice-text">
                      {langCode === 'tr'
                        ? 'Henüz görev gelmedi. Claude Code’u kapatıp yeniden açın (yeni sohbet), ardından bir görev verin. Eski sürüm mü? Şununla güncelleyin: claude update'
                        : 'No task has come in yet. Close Claude Code and open it again (a new chat), then give it a task. An old version? Update it with: claude update'}
                    </em>

                    <div className="ai-api-key-box">
                      <button
                        type="button"
                        className="ai-get-key-btn"
                        onClick={() =>
                          window.twocode?.openExternal?.('https://console.anthropic.com/settings/keys')
                        }
                        title={langCode === 'tr' ? "Anthropic Console'a git ve API anahtarı oluştur" : 'Go to Anthropic Console and create an API key'}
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
                          onChange={(e) => {
                            updateSetting({ claudeApiKey: e.target.value.trim() });
                            setKeyVerify((prev) => ({ ...prev, claude: null }));
                          }}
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
                        <button
                          type="button"
                          className={`key-verify-btn ${keyVerify.claude?.state === 'ok' ? 'is-ok' : keyVerify.claude?.state === 'error' ? 'is-err' : ''}`}
                          onClick={() => verifyProviderKey('claude', settings.claudeApiKey)}
                          disabled={keyVerify.claude?.state === 'checking'}
                        >
                          {keyVerify.claude?.state === 'checking'
                            ? (langCode === 'tr' ? 'Kontrol...' : 'Testing...')
                            : keyVerify.claude?.state === 'ok'
                              ? (langCode === 'tr' ? '✓ Bağlandı' : '✓ Connected')
                              : keyVerify.claude?.state === 'error'
                                ? (langCode === 'tr' ? '✕ Geçersiz' : '✕ Invalid')
                                : (langCode === 'tr' ? 'Test Et' : 'Test')}
                        </button>
                      ) : null}
                    </div>
                    {keyVerify.claude?.state === 'error' && keyVerify.claude?.detail && (
                      <div className="key-verify-error">{keyVerify.claude.detail}</div>
                    )}
                  </div>
                </div>
                <div className="row-right-group">
                  <span
                    className={`status-badge ${settings.claudeApiKey ? 'green' : 'amber'}`}
                  >
                      {settings.claudeApiKey ? (langCode === 'tr' ? 'API anahtarı kayıtlı' : 'API key saved') : (langCode === 'tr' ? 'Anahtar bekleniyor' : 'Waiting for key')}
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

              {/* 2. Codex */}
              <div className="settings-row align-top">
                <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                  <span className="ai-badge-icon lg codex">
                    <ProviderSymbol provider="codex" size={22} />
                  </span>
                  <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                    <strong>Codex</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Sizin için kod yazarken OpenAI Codex’i (uygulama, terminal veya VS Code) takip eder. Aşağıdaki API anahtarı Bedo sohbeti içindir; Codex oturumu API erişimi sağlamaz.'
                        : 'Follows OpenAI Codex (the app, the terminal or VS Code) while it codes for you. The API key below is for Bedo chat; Codex sign-in does not provide API access.'}
                    </span>

                    <div className="ai-api-key-box">
                      <button
                        type="button"
                        className="ai-get-key-btn"
                        onClick={() =>
                          window.twocode?.openExternal?.('https://platform.openai.com/api-keys')
                        }
                        title={langCode === 'tr' ? "OpenAI Platform'a git ve API anahtarı oluştur" : 'Go to OpenAI Platform and create an API key'}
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
                          onChange={(e) => {
                            updateSetting({ codexApiKey: e.target.value.trim() });
                            setKeyVerify((prev) => ({ ...prev, openai: null }));
                          }}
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
                        <button
                          type="button"
                          className={`key-verify-btn ${keyVerify.openai?.state === 'ok' ? 'is-ok' : keyVerify.openai?.state === 'error' ? 'is-err' : ''}`}
                          onClick={() => verifyProviderKey('openai', settings.codexApiKey)}
                          disabled={keyVerify.openai?.state === 'checking'}
                        >
                          {keyVerify.openai?.state === 'checking'
                            ? (langCode === 'tr' ? 'Kontrol...' : 'Testing...')
                            : keyVerify.openai?.state === 'ok'
                              ? (langCode === 'tr' ? '✓ Bağlandı' : '✓ Connected')
                              : keyVerify.openai?.state === 'error'
                                ? (langCode === 'tr' ? '✕ Geçersiz' : '✕ Invalid')
                                : (langCode === 'tr' ? 'Test Et' : 'Test')}
                        </button>
                      ) : null}
                    </div>
                    {keyVerify.openai?.state === 'error' && keyVerify.openai?.detail && (
                      <div className="key-verify-error">{keyVerify.openai.detail}</div>
                    )}
                  </div>
                </div>
                <div className="row-right-group">
                  <span
                    className={`status-badge ${settings.codexApiKey ? 'green' : 'amber'}`}
                  >
                      {settings.codexApiKey ? (langCode === 'tr' ? 'API anahtarı kayıtlı' : 'API key saved') : (langCode === 'tr' ? 'Anahtar bekleniyor' : 'Waiting for key')}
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

              {/* 3. Gemini CLI */}
              <div className="settings-row align-top">
                <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                  <span className="ai-badge-icon lg gemini">
                    <RealAppIcon sc={{ id: 'settings-cli-gemini', type: 'gemini' }} size={22} />
                  </span>
                  <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                    <strong>Gemini CLI</strong>
                    <span>
                      {langCode === 'tr' ? 'Terminal ve VS Code oturumlarında Google Gemini CLI’ı takip eder.' : 'Follows Google Gemini CLI in the terminal and VS Code sessions.'}
                    </span>

                    <div className="ai-api-key-box">
                      <button
                        type="button"
                        className="ai-get-key-btn"
                        onClick={() =>
                          window.twocode?.openExternal?.('https://aistudio.google.com/app/apikey')
                        }
                        title={langCode === 'tr' ? "Google AI Studio'dan Ücretsiz Gemini API anahtarı al" : 'Get a free Gemini API key from Google AI Studio'}
                      >
                        <ExternalLink size={12} />
                        <span>{langCode === 'tr' ? 'API Anahtarı Al' : 'Get API Key'}</span>
                      </button>
                      <div className="ai-api-key-input-wrap">
                        <input
                          type={showKeyGemini ? 'text' : 'password'}
                          className="ai-api-key-input"
                          placeholder="AIzaSy... / AQ...."
                          value={settings.geminiApiKey || ''}
                          onChange={(e) => {
                            updateSetting({ geminiApiKey: e.target.value.trim() });
                            setKeyVerify((prev) => ({ ...prev, gemini: null }));
                          }}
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
                        <button
                          type="button"
                          className={`key-verify-btn ${keyVerify.gemini?.state === 'ok' ? 'is-ok' : keyVerify.gemini?.state === 'error' ? 'is-err' : ''}`}
                          onClick={() => verifyProviderKey('gemini', settings.geminiApiKey)}
                          disabled={keyVerify.gemini?.state === 'checking'}
                        >
                          {keyVerify.gemini?.state === 'checking'
                            ? (langCode === 'tr' ? 'Kontrol...' : 'Testing...')
                            : keyVerify.gemini?.state === 'ok'
                              ? (langCode === 'tr' ? '✓ Bağlandı' : '✓ Connected')
                              : keyVerify.gemini?.state === 'error'
                                ? (langCode === 'tr' ? '✕ Geçersiz' : '✕ Invalid')
                                : (langCode === 'tr' ? 'Test Et' : 'Test')}
                        </button>
                      ) : null}
                    </div>
                    {keyVerify.gemini?.state === 'error' && keyVerify.gemini?.detail && (
                      <div className="key-verify-error">{keyVerify.gemini.detail}</div>
                    )}
                  </div>
                </div>
                <div className="row-right-group">
                  <span
                    className={`status-badge ${settings.geminiApiKey ? 'green' : 'amber'}`}
                  >
                      {settings.geminiApiKey ? (langCode === 'tr' ? 'API anahtarı kayıtlı' : 'API key saved') : (langCode === 'tr' ? 'Anahtar bekleniyor' : 'Waiting for key')}
                  </span>
                  <button
                    type="button"
                    className={`settings-switch ${settings.geminiEnabled !== false ? 'on' : ''}`}
                    onClick={() =>
                      updateSetting({
                        geminiEnabled: settings.geminiEnabled === false ? true : false,
                      })
                    }
                  >
                    <i />
                  </button>
                </div>
              </div>

              {/* 4. Antigravity */}
              <div className="settings-row align-top">
                <div className="row-left-with-icon align-top" style={{ flex: 1 }}>
                  <span className="ai-badge-icon lg antigravity">
                    <ProviderSymbol provider="antigravity" size={20} />
                  </span>
                  <div className="row-text-col" style={{ flex: 1, minWidth: 0 }}>
                    <strong>Antigravity</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Yerel etkinlik kancası üzerinden Antigravity uygulamasını ve bağımsız IDE’yi izler.'
                        : 'Monitors Antigravity App and the standalone IDE through the local activity hook.'}
                    </span>
                  </div>
                </div>
                <div className="row-right-group">
                  <span className={`status-badge ${agentIntegration.antigravityConnected ? 'green' : 'amber'}`}>
                    {agentIntegration.antigravityConnected ? (langCode === 'tr' ? 'Kanca kurulu' : 'Hook installed') : (langCode === 'tr' ? 'Bağlı değil' : 'Not connected')}
                  </span>
                  <button
                    type="button"
                    className={`settings-switch ${
                      settings.antigravityEnabled !== false ? 'on' : ''
                    }`}
                    onClick={() =>
                      updateSetting({
                        antigravityEnabled: settings.antigravityEnabled === false ? true : false,
                      })
                    }
                  >
                    <i />
                  </button>
                </div>
              </div>
            </div>
          </div>
  );
}
