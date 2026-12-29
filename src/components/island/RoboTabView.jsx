import React, { Suspense, lazy } from 'react';
import { isOperatorActive, reduceOperatorStatus } from '../../operator/operatorState.mjs';
import { playRoboSound } from '../../sounds';
const BedoStage = lazy(() => import('../BedoStage'));

export default function RoboTabView({ bedoMicLevel, bedoStatus, bedoUserTranscript, bedoWebcamFrame, documentVisible, islandMode, islandModeRef, islandSettings, langCode, lastVisionContextRef, operatorActive, operatorState, operatorStateRef, pendingBuddyImage, pythonBootstrapStatus, roboLoading, roboMood, roboQuestion, roboReaction, roboReply, roboResearchState, roboStreaming, setBedoStatus, setBedoUserTranscript, setIslandMode, setIslandSettings, setOperatorState, setPendingBuddyImage, setRoboQuestion, setRoboReply, setSelectedAiProvider, setSystemMicMuted, setVoiceSteerActive, submitRoboPrompt, systemMicMuted, t, triggerRoboReaction }) {
  return (
                      <Suspense fallback={null}>
                      <BedoStage
                        status={bedoStatus}
                        systemMicMuted={systemMicMuted}
                        speakerVolume={
                          Number.isFinite(Number(bedoStatus.speakerVolume))
                            ? Number(bedoStatus.speakerVolume)
                            : Number.isFinite(Number(islandSettings.bedoSpeakerVolume))
                              ? Number(islandSettings.bedoSpeakerVolume)
                              : 1
                        }
                        speakerMuted={
                          typeof bedoStatus.speakerMuted === 'boolean'
                            ? bedoStatus.speakerMuted
                            : Boolean(islandSettings.bedoSpeakerMuted)
                        }
                        webcamFrame={bedoWebcamFrame}
                        micLevel={bedoMicLevel}
                        roboMood={roboMood}
                        roboReaction={roboReaction}
                        outfit={islandSettings.outfit || 'None'}
                        seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
                    countryCode={islandSettings.countryCode || 'AUTO'}
                        blinkingEnabled={islandSettings.blinkingEnabled !== false}
                        documentVisible={documentVisible && islandMode === 'expanded'}
                        userTranscript={bedoUserTranscript}
                        reply={roboReply}
                        loading={roboLoading}
                        researchState={roboResearchState}
                        isStreaming={roboStreaming}
                        question={roboQuestion}
                        pendingBuddyImage={pendingBuddyImage}
                        hasApiKey={Boolean(
                          islandSettings.geminiApiKey?.trim() ||
                          islandSettings.codexApiKey?.trim() ||
                          islandSettings.openaiApiKey?.trim() ||
                          islandSettings.claudeApiKey?.trim()
                        )}
                        activeProvider={
                          islandSettings.geminiApiKey?.trim()
                            ? 'gemini'
                            : (islandSettings.codexApiKey || islandSettings.openaiApiKey)?.trim()
                              ? 'openai'
                              : islandSettings.claudeApiKey?.trim()
                                ? 'claude'
                                : null
                        }
                        pythonBootstrapStatus={pythonBootstrapStatus}
                        langCode={langCode}
                        operatorState={operatorState}
                        operatorAgentMode={Boolean(operatorState.agentModeEnabled)}
                        operatorBusy={operatorActive}
                        t={t}
                        onToggleOperatorAgentMode={(next) => {
                          const enabled = Boolean(next);
                          setOperatorState((prev) =>
                            reduceOperatorStatus(prev, { type: 'set_agent_mode', enabled })
                          );
                          window.twocode?.operatorSetAgentMode?.(enabled);
                        }}
                        onAttachBuddyImage={(dataUrl) => {
                          if (dataUrl) {
                            setSelectedAiProvider('Bedo');
                            setPendingBuddyImage(dataUrl);
                          }
                        }}
                        onOperatorStop={(source = 'stop_button') => {
                          setVoiceSteerActive(false);
                          window.twocode?.operatorStopTask?.(source);
                        }}
                        onOperatorApprove={(approval) =>
                          window.twocode?.operatorResolveApproval?.({
                            taskId: operatorState.taskId,
                            approvalId: approval?.approvalId,
                            approved: true,
                          })
                        }
                        onOperatorReject={(approval) =>
                          window.twocode?.operatorResolveApproval?.({
                            taskId: operatorState.taskId,
                            approvalId: approval?.approvalId,
                            approved: false,
                          })
                        }
                        onMinimizeToOperatorPill={() => {
                          if (isOperatorActive(operatorStateRef.current)) {
                            islandModeRef.current = 'operator-live';
                            setIslandMode('operator-live');
                          }
                        }}
                        onQuestionChange={setRoboQuestion}
                        onSubmit={() => submitRoboPrompt()}
                        onClearBuddyImage={() => setPendingBuddyImage(null)}
                        onValidateApiKey={(provider, apiKey) =>
                          window.twocode?.validateApiKey?.({ provider, apiKey })
                        }
                        onSaveApiKey={async (provider, key) => {
                          if (provider === 'openai') {
                            setIslandSettings((prev) => ({ ...prev, codexApiKey: key }));
                            await window.twocode?.saveSettings?.({ codexApiKey: key });
                          } else if (provider === 'claude') {
                            setIslandSettings((prev) => ({ ...prev, claudeApiKey: key }));
                            await window.twocode?.saveSettings?.({ claudeApiKey: key });
                          } else {
                            setIslandSettings((prev) => ({ ...prev, geminiApiKey: key }));
                            await window.twocode?.saveSettings?.({ geminiApiKey: key });
                            await window.twocode?.bedoStart?.({ apiKey: key, startPaused: false });
                          }
                          triggerRoboReaction('happy', 3, 1800);
                          playRoboSound('happy', islandSettings.soundEffects !== false);
                        }}
                        onOpenApiKeyPage={(url) => {
                          window.twocode?.openExternal?.(url || 'https://aistudio.google.com/apikey');
                        }}
                        onOpenSettings={() => {
                          window.twocode?.openSettingsWindow?.('connections');
                        }}
                        onToggleMute={() => {
                          if (systemMicMuted) {
                            window.twocode?.setSystemMicMuted?.(false).then((res) => {
                              if (typeof res === 'boolean') setSystemMicMuted(res);
                              else setSystemMicMuted(false);
                            });
                            window.twocode?.bedoSetSystemMicMuted?.(false);
                            if (bedoStatus.muted) window.twocode?.bedoSetMuted?.(false);
                            return;
                          }
                          window.twocode?.bedoSetMuted?.(!bedoStatus.muted);
                        }}
                        onSpeakerVolumeChange={(vol) => {
                          setBedoStatus((prev) => ({ ...prev, speakerVolume: vol }));
                          setIslandSettings((prev) => ({ ...prev, bedoSpeakerVolume: vol }));
                          window.twocode?.bedoSetSpeakerVolume?.(vol);
                        }}
                        onToggleSpeakerMute={(nextMuted) => {
                          const flag = Boolean(nextMuted);
                          setBedoStatus((prev) => ({ ...prev, speakerMuted: flag }));
                          setIslandSettings((prev) => ({ ...prev, bedoSpeakerMuted: flag }));
                          window.twocode?.bedoSetSpeakerMuted?.(flag);
                        }}
                        onTogglePause={() => window.twocode?.bedoSetPaused?.(!bedoStatus.paused)}
                        onToggleWebcam={() => window.twocode?.bedoSetWebcam?.(!bedoStatus.webcamActive)}
                        onStartBuddy={() => window.twocode?.startBedoBuddy?.()}
                        onCopyReply={() => {
                          if (roboReply) window.twocode?.copyText(roboReply);
                          playRoboSound('tap', islandSettings.soundEffects !== false);
                        }}
                        onClearReply={() => {
                          setRoboReply(null);
                          setBedoUserTranscript('');
                          lastVisionContextRef.current = { imageDataUrl: null, turns: [] };
                          window.twocode?.newBedoChatSession?.();
                        }}
                        onPokeEyes={() => {
                          triggerRoboReaction('happy', 3, 1200);
                          playRoboSound('happy', islandSettings.soundEffects !== false);
                        }}
                      />
                      </Suspense>
  );
}
