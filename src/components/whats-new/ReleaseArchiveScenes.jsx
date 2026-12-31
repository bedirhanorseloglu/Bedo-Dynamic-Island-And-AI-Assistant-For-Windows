import React, { useRef } from 'react';
import RoboEyes from '../../RoboEyes';
import { createTranslator } from '../../i18n';
import SystemHudLayer from '../island/SystemHudLayer';
import CodeTabView from '../island/CodeTabView';
import ChatHistoryThread from '../chat-history/ChatHistoryThread';
import '../chat-history/chat-history.css';
import '../island-yield/island-yield.css';
import { RealExpandedIsland, RealIslandShowcaseHost, ShowcaseCursor } from './RealIslandShowcaseHost';

export function RestingFace({ appearance, asleep }) {
  return (
    <div className="idle-resting-row">
      <div className="idle-eyes-center">
        <RoboEyes size="normal" trackCursor={false} blinkingEnabled={!asleep}
          mood={asleep ? 'dnd-sleep' : 'normal'} outfit={appearance.outfit}
          seasonalOutfits={appearance.seasonalOutfits} />
      </div>
    </div>
  );
}

function RestingIsland({ appearance, asleep, state = '' }) {
  return (
    <div className={'notch-morph-shell state-idle mode-home style-attached size-normal ' + state}>
      <div className="morph-layer layer-idle is-visible">
        <RestingFace appearance={appearance} asleep={asleep} />
      </div>
    </div>
  );
}

export function IdleScene({ step, appearance, langCode }) {
  return (
    <RealIslandShowcaseHost langCode={langCode}>
      <RestingIsland appearance={appearance} asleep={step === 1} />
    </RealIslandShowcaseHost>
  );
}

export function YieldScene({ step, appearance, langCode }) {
  return (
    <RealIslandShowcaseHost langCode={langCode}>
      <RestingIsland appearance={appearance} state={step === 1 ? 'is-pointer-yielding' : ''} />
      <ShowcaseCursor x={step === 1 ? 312 : 195} y={step === 1 ? 9 : 92} />
    </RealIslandShowcaseHost>
  );
}

export function GameScene({ step, appearance, langCode }) {
  return (
    <RealIslandShowcaseHost langCode={langCode} badge={step === 1 && (langCode === 'tr' ? 'Tam ekran' : 'Full screen')}>
      <RestingIsland appearance={appearance} state={step === 1 ? 'is-tucked' : ''} />
    </RealIslandShowcaseHost>
  );
}

export function HudScene({ step, langCode }) {
  return (
    <RealIslandShowcaseHost langCode={langCode}>
      <div className="notch-morph-shell state-hud style-attached size-normal" style={{ '--music-accent-rgb': '125, 211, 252' }}>
        <SystemHudLayer hudOverlay={{ type: 'brightness', value: step ? 75 : 25 }}
          islandMode="hud" t={createTranslator(langCode)} />
      </div>
    </RealIslandShowcaseHost>
  );
}

export function ChatScene({ step, appearance, langCode, example }) {
  const scrollRef = useRef(null);
  const tr = langCode === 'tr';
  const question = example?.question ?? (tr ? 'Toplantı ne zaman?' : 'When is the meeting?');
  const reply = example?.reply ?? (tr ? 'Yarın saat 14.00’te.' : 'Tomorrow at 2 PM.');
  return (
    <RealIslandShowcaseHost langCode={langCode} designHeight={390} centered>
      <ChatHistoryThread langCode={langCode} locale={tr ? 'tr-TR' : 'en-US'} scrollRef={scrollRef}
        resolvedRobo={appearance} session={{ title: example ? 'WhatsApp' : tr ? 'Toplantı' : 'Meeting' }}
        chatSending={!step} pendingUserText={step ? '' : question}
        messages={step ? [{ id: 'meeting', userText: question, assistantText: reply, timestamp: new Date(2026, 0, 1, 9, 41).getTime() }] : []} />
    </RealIslandShowcaseHost>
  );
}

export function AgentScene({ step, appearance, langCode }) {
  return (
    <RealIslandShowcaseHost langCode={langCode}>
      <RealExpandedIsland activeTab="code" {...appearance} langCode={langCode}>
        <CodeTabView islandSettings={{ soundEffects: false }} activeThinkingCount={step ? 0 : 1}
          t={createTranslator(langCode)} jobsToday={step} agentBreakdown={{ total: 0, items: [] }}
          agentIntegration={{ codexConnected: true }} agentFilter="all"
          filteredAgentJobs={[{ id: 'demo', agent: 'Codex', type: step ? 'done' : 'thinking',
            title: langCode === 'tr' ? 'Takvim görünümü' : 'Calendar layout', time: '09:41' }]} />
      </RealExpandedIsland>
    </RealIslandShowcaseHost>
  );
}
