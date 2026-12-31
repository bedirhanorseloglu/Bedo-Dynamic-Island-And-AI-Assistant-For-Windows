import Choices, { indicatorOptions } from '../settings/IslandChoices';
import React from 'react';
import { RealIslandShowcaseHost } from './RealIslandShowcaseHost';
import IslandSample from '../settings/IslandSample';
import GamePreview from '../settings/GamePreview';
import { gameProfiles } from '../../settings/gameProfiles.mjs';
import InstalledAppsBrowser from '../installed-apps/InstalledAppsBrowser';
import ChatHistorySidebar from '../chat-history/ChatHistorySidebar';
import { filterChatSessions } from '../../chat/chatHistoryModel.mjs';
import '../settings/island-appearance.css';
import '../settings/game-optimization.css';
import '../chat-history/chat-history.css';
import './release110.css';

function Sample({ appearance, langCode, expanded = false, left = 'Nothing', right = 'Nothing' }) {
  return <div className="release-slots"><IslandSample
    settings={{ ...appearance, islandStyle: 'Floating', leftOfRobo: left, rightOfRobo: right }}
    langCode={langCode} expanded={expanded} numberFontIndex={0}/></div>;
}

export function RedesignScene(props) {
  return <Sample {...props} expanded={props.step === 1}/>;
}

function IndicatorScene({ appearance, langCode, step, target }) {
  const tr = langCode === 'tr';
  const left = target === 'Date';
  const value = step ? target : 'Nothing';
  const label = left ? (tr ? 'Sol gösterge' : 'Left indicator') : (tr ? 'Sağ gösterge' : 'Right indicator');
  return <RealIslandShowcaseHost designWidth={475} designHeight={240} centered langCode={langCode}>
    <div className="island-appearance release-indicators">
      <Sample appearance={appearance} langCode={langCode} left={left ? value : 'Date'} right={left ? 'Time' : value}/>
      <div className="release-choices">
        <strong>{label}</strong>
        <Choices label={label} value={value} options={indicatorOptions(langCode)} select={() => {}}/>
      </div>
    </div>
  </RealIslandShowcaseHost>;
}

export function DateSlotScene(props) {
  return <IndicatorScene {...props} target="Date"/>;
}

export function UnreadSlotScene(props) {
  return <IndicatorScene {...props} target="Unread"/>;
}

export function GameProfilesScene({ appearance, langCode, step }) {
  return <RealIslandShowcaseHost designWidth={550} designHeight={280} centered langCode={langCode}>
    <div className="game-settings release-game">
      <GamePreview settings={{ ...appearance, ...gameProfiles.balanced }} langCode={langCode}
        scene={['desktop', 'game', 'brightness'][step]} select={() => {}}/>
    </div>
  </RealIslandShowcaseHost>;
}

const apps = ['Framer', 'Terminal', 'Notion', 'Obsidian'].map(name => ({ id: name, name, path: name + '.exe' }));

export function AppsViewScene({ langCode, step }) {
  return <RealIslandShowcaseHost designWidth={444} designHeight={234} centered langCode={langCode}>
    <div className="release-apps">
      <InstalledAppsBrowser installedApps={apps} installedAppsQuery={step ? 'Fra' : ''}
        pinnedApps={step === 2 ? [apps[0]] : []} langCode={langCode}/>
    </div>
  </RealIslandShowcaseHost>;
}

export function ChatReturnScene({ langCode, step }) {
  const tr = langCode === 'tr';
  const sessions = ['text', 'voice'].map((source, i) => ({
    id: source, sources: [source], items: [{ source }], lastTs: Date.now() - (i + 1) * 60000,
    title: (tr ? ['Haftalık plan', 'Sunum provası'] : ['Weekly plan', 'Presentation rehearsal'])[i],
    preview: (tr ? ['Pazartesi başlayalım.', 'İlk cümleyi tekrar edelim.'] : ['Let’s start Monday.', 'Let’s repeat the opening line.'])[i],
  }));
  const filter = step ? 'voice' : 'all';
  return <RealIslandShowcaseHost designWidth={350} designHeight={340} centered langCode={langCode}>
    <div className="release-chat">
      <ChatHistorySidebar langCode={langCode} locale={tr ? 'tr-TR' : 'en-US'} totalSessionCount={sessions.length}
        activeFilter={filter} groupedBuckets={[{ id: 'today', label: tr ? 'Bugün' : 'Today',
          sessions: filterChatSessions(sessions, { filter }) }]}/>
    </div>
  </RealIslandShowcaseHost>;
}
