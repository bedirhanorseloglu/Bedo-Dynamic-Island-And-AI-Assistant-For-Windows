import React from 'react';
import { shouldMountCollapsedLayer } from '../../performance/memoryHygiene.mjs';
import OperatorLiveStrip from '../operator/OperatorLiveStrip.jsx';
import { reduceOperatorStatus } from '../../operator/operatorState.mjs';

export default function OperatorLiveLayer({ bedoStatus, islandMode, islandModeRef, islandSettings, langCode, operatorState, setActiveTab, setBedoUserTranscript, setIslandMode, setIslandOverlay, setNotificationHistoryOpen, setOperatorState, setRoboMood, setRoboReply, setRoboReplyProvider, setSelectedAiProvider, setShowMenu, setVoiceSteerActive, steerOperatorTask, t, voiceSteerActive, voiceSteerActiveRef }) {
  return (
        <div className={`morph-layer layer-operator-live ${islandMode === 'operator-live' ? 'is-visible' : ''}`}>
          {shouldMountCollapsedLayer('operator-live', islandMode) && (
          <OperatorLiveStrip
            operatorState={operatorState}
            settings={islandSettings}
            t={t}
            voiceSteerActive={voiceSteerActive}
            onToggleSteeringOpen={(open) =>
              setOperatorState((prev) =>
                reduceOperatorStatus(prev, { type: 'set_steering_open', open: Boolean(open) })
              )
            }
            onSteer={({ text, referenceImageDataUrl }) =>
              steerOperatorTask({
                taskId: operatorState.taskId,
                text,
                referenceImageDataUrl,
                language: langCode,
                source: 'live_strip_steer',
                setBedoUserTranscript,
                setRoboReply,
                setRoboReplyProvider,
                setRoboMood,
              })
            }
            onToggleVoiceSteer={() => {
              const next = !voiceSteerActiveRef.current;
              voiceSteerActiveRef.current = next;
              setVoiceSteerActive(next);
              if (next) {
                if (bedoStatus.muted) {
                  window.twocode?.bedoSetMuted?.(false);
                }
                window.twocode?.bedoSetPaused?.(false);
              } else {
                window.twocode?.bedoSetPaused?.(true);
              }
            }}
            onExpandToBedo={() => {
              setOperatorState((prev) =>
                reduceOperatorStatus(prev, { type: 'set_steering_open', open: false })
              );
              setShowMenu(false);
              setNotificationHistoryOpen(false);
              setIslandOverlay(null);
              setActiveTab('robo');
              setSelectedAiProvider('Bedo');
              islandModeRef.current = 'expanded';
              setIslandMode('expanded');
            }}
            onApprove={(approval) =>
              window.twocode?.operatorResolveApproval?.({
                taskId: operatorState.taskId,
                approvalId: approval?.approvalId,
                approved: true,
              })
            }
            onReject={(approval) =>
              window.twocode?.operatorResolveApproval?.({
                taskId: operatorState.taskId,
                approvalId: approval?.approvalId,
                approved: false,
              })
            }
            onStop={(source = 'stop_button') => {
              setVoiceSteerActive(false);
              window.twocode?.operatorStopTask?.(source);
            }}
          />
          )}
        </div>
  );
}
