import React from 'react';
import { Check } from 'lucide-react';
import { playRoboSound } from '../../sounds';

export default function CodeTabView({ islandSettings, activeThinkingCount, t, jobsToday, agentBreakdown, pendingApproval, handleApprovalDecision, agentIntegration, selectedAgentJob, setSelectedAgentJobId, agentFilter, setAgentFilter, copiedAgentJobId, setCopiedAgentJobId, filteredAgentJobs, agentNowTick }) {
  return (
                      <div className="codex-view">
                        <div className="codex-left-col">
                          <div
                            className="codex-giant-eyes"
                            onClick={() => playRoboSound('happy', islandSettings.soundEffects !== false)}
                            title="Robo"
                          >
                            <span className="giant-eye" />
                            <span className="giant-eye" />
                          </div>
                          {activeThinkingCount > 0 && (
                            <span className="codex-active-badge">
                              <i />
                              {t('agents.activeCount', { count: activeThinkingCount })}
                            </span>
                          )}
                          <div className="codex-jobs-counter">{jobsToday}</div>
                          <div className="codex-jobs-label">
                            <i className="codex-white-sq" />
                            <span>{t('agents.jobsToday')}</span>
                          </div>
                          {agentBreakdown.total > 0 && (
                            <div
                              className="codex-breakdown-bar"
                              title={agentBreakdown.items.map((b) => `${b.label}: ${b.count}`).join(' · ')}
                            >
                              {agentBreakdown.items.map((b) => (
                                <span
                                  key={b.key}
                                  style={{
                                    width: `${(b.count / agentBreakdown.total) * 100}%`,
                                    background: b.color,
                                  }}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="codex-right-col">
                          <div className="codex-header-row">
                            <h3 className="codex-title" title={t('agents.titleTooltip')}>{t('agents.title')}</h3>
                            <div className="codex-header-actions">
                              {pendingApproval ? (
                                <div className="approval-inline-btns">
                                  <button type="button" className="btn-allow-sm" onClick={() => handleApprovalDecision(true)}>{t('agents.allow')}</button>
                                  <button type="button" className="btn-deny-sm" onClick={() => handleApprovalDecision(false)}>{t('agents.deny')}</button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="codex-bridge-pill"
                                  onClick={() => window.twocode?.openSettingsWindow?.('agents')}
                                  title={t('agents.bridgeTooltip')}
                                >
                                  <span className={`bridge-dot ${agentIntegration.codexConnected ? 'is-on' : ''}`} />
                                  <span>Codex</span>
                                  <span className={`bridge-dot ${agentIntegration.antigravityConnected ? 'is-on' : ''}`} />
                                  <span>Antigravity</span>
                                </button>
                              )}
                            </div>
                          </div>
                          {pendingApproval && (pendingApproval.command || pendingApproval.file || pendingApproval.title) && (
                            <div className="codex-approval-banner">
                              <strong>{t('agents.wantsApproval', { agent: pendingApproval.agent || 'Agent' })}</strong>
                              <span>{pendingApproval.command || pendingApproval.file || pendingApproval.title}</span>
                            </div>
                          )}
                          <div className="codex-recently-card">
                            <div className="recently-heading-row">
                              <span className="recently-heading">{t('agents.activityHeading')}</span>
                              {selectedAgentJob ? (
                                <button
                                  type="button"
                                  className="recently-back-btn"
                                  onClick={() => setSelectedAgentJobId(null)}
                                >
                                  {t('agents.backToList')}
                                </button>
                              ) : agentBreakdown.items.length > 1 ? (
                                <div className="codex-filter-pills">
                                  <button
                                    type="button"
                                    className={`codex-filter-pill ${agentFilter === 'all' ? 'is-active' : ''}`}
                                    onClick={() => setAgentFilter('all')}
                                  >
                                    {t('agents.all')}
                                  </button>
                                  {agentBreakdown.items.map((b) => (
                                    <button
                                      key={b.key}
                                      type="button"
                                      className={`codex-filter-pill ${agentFilter === b.key ? 'is-active' : ''}`}
                                      onClick={() => setAgentFilter(b.key)}
                                    >
                                      {b.label === 'Antigravity' ? 'AGY' : b.label}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                            {selectedAgentJob ? (
                              <div className="recently-detail-box">
                                <div className="recently-detail-meta">
                                  <span>{selectedAgentJob.agent || 'Agent'}</span>
                                  <span>{selectedAgentJob.time}</span>
                                </div>
                                <p className="recently-detail-text">
                                  {selectedAgentJob.detail || selectedAgentJob.title}
                                </p>
                                {(selectedAgentJob.command || selectedAgentJob.file) && (
                                  <div className="recently-detail-context">
                                    <code>{selectedAgentJob.command || selectedAgentJob.file}</code>
                                  </div>
                                )}
                                <div className="recently-detail-actions">
                                  <button
                                    type="button"
                                    className="recently-action-btn"
                                    onClick={() => {
                                      const text = selectedAgentJob.detail || selectedAgentJob.title || '';
                                      navigator.clipboard?.writeText(text);
                                      setCopiedAgentJobId(selectedAgentJob.id);
                                      setTimeout(() => setCopiedAgentJobId(null), 1400);
                                    }}
                                    >
                                      {copiedAgentJobId === selectedAgentJob.id ? t('agents.copied') : t('agents.copy')}
                                    </button>
                                    <button
                                      type="button"
                                      className="recently-action-btn"
                                      onClick={() => window.twocode?.focusAgentWindow?.({
                                        agent: selectedAgentJob.agent,
                                        file: selectedAgentJob.file,
                                        title: selectedAgentJob.title,
                                      })}
                                    >
                                      {t('agents.goToWindow')}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="recently-list">
                                  {filteredAgentJobs.length === 0 ? (
                                    <div className="recently-row">
                                      <span className="recently-prompt-text" style={{ opacity: 0.5 }}>
                                        {agentIntegration.codexConnected || agentIntegration.antigravityConnected
                                          ? t('agents.emptyConnected')
                                          : t('agents.emptyDisconnected')}
                                      </span>
                                    </div>
                                  ) : (
                                    filteredAgentJobs.slice(0, 4).map((job) => {
                                      const elapsedSec = job.type === 'thinking' && job.timestamp
                                        ? Math.max(0, Math.floor((agentNowTick - job.timestamp) / 1000))
                                        : null;
                                      return (
                                        <button
                                          key={job.id}
                                          type="button"
                                          className="recently-row recently-row-btn"
                                          onClick={() => setSelectedAgentJobId(job.id)}
                                          title={t('agents.viewDetail')}
                                        >
                                          <span className={`recently-check-circle ${job.type === 'thinking' ? 'is-agent-thinking' : job.type === 'error' ? 'is-agent-error' : job.type === 'interrupted' ? 'is-agent-interrupted' : ''}`}>
                                            {job.type === 'thinking' ? <i /> : job.type === 'error' ? <span>!</span> : <Check size={11} strokeWidth={3.2} color="#000000" />}
                                          </span>
                                          <span className="recently-prompt-wrap">
                                            <span className="recently-prompt-text">{job.title}</span>
                                            {(job.command || job.file) && (
                                              <span className="recently-sub-meta">{job.command || job.file}</span>
                                            )}
                                          </span>
                                          <span className="recently-time">
                                            {job.agent} · {job.type === 'thinking' ? `${t('agents.thinking')}${elapsedSec !== null ? ` · ${elapsedSec}s` : ''}` : job.type === 'error' ? t('agents.error') : job.type === 'interrupted' ? t('agents.interrupted') : job.time}
                                          </span>
                                      </button>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
  );
}
