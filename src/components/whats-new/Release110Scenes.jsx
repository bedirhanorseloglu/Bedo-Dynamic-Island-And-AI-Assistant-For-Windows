import React from 'react';
import { RealExpandedIsland, RealIslandShowcaseHost, ShowcaseCursor } from './RealIslandShowcaseHost';
import { AgentScene, ChatScene, GameScene } from './ReleaseArchiveScenes';
import ClipsTabView from '../island/ClipsTabView';
import { createTranslator } from '../../i18n';
import { ControlCenterClockAppsScene, NotesCanvasPeekScene } from './Release1015Scenes';
import GuardPrompt from '../focus-guard/GuardPrompt';
import WhatsAppSettings from '../settings/WhatsAppSettings';
import IslandSample from '../settings/IslandSample';
import '../settings/island-appearance.css';
import '../../styles/settings/row-controls.css';
import './release110.css';

function conversation(props, tr, en) {
  const [question, reply] = props.langCode === 'tr' ? tr : en;
  return <ChatScene {...props} example={{question, reply}}/>;
}

export function WaSummaryScene(p) {
  return conversation(p, ['WhatsApp mesajlarını özetle', 'Deniz saati üçe aldı. Ece sunumu hazırlıyor.'],
    ['Summarize WhatsApp messages', 'Deniz moved the meeting to three. Ece is preparing the slides.']);
}
export function WaDraftScene(p) {
  return conversation(p, ['Son WhatsApp mesajına cevap hazırla', 'Taslak: Üç bana da uyar. Görüşürüz!'],
    ['Draft a reply to the last WhatsApp message', 'Draft: Three works for me too. See you then!']);
}
export function WaSelfScene(p) {
  return conversation(p, ['WhatsApp’tan kendime süt al yaz', 'Not hazır. WhatsApp’ta kendini seç.'],
    ['Write “Buy milk” to myself on WhatsApp', 'Note ready. Choose yourself in WhatsApp.']);
}

function Preference({langCode,step,field,value=true}) {
  return <RealIslandShowcaseHost designWidth={570} designHeight={190} centered langCode={langCode}>
    <div className="release-wa"><WhatsAppSettings tr={langCode==='tr'} only={field}
      settings={{[field]:step ? value : false}} updateSetting={()=>{}}/></div>
    <ShowcaseCursor x={value===true ? 513 : 410} y={96} clicking={step===1}/>
  </RealIslandShowcaseHost>;
}
export function WaGroupsScene(p){return <Preference {...p} field="waGroups"/>}
export function WaPrivateScene(p){return <Preference {...p} field="waPrivate"/>}
export function WaCompactScene(p){return <Preference {...p} field="waCompact"/>}
export function WaPriorityScene(p){return <Preference {...p} field="waPriority" value="Deniz"/>}
export function WaMutedScene(p){return <Preference {...p} field="waMuted" value="Ece"/>}

export function RestSlotsScene({appearance,langCode,step}){
  return <div className="release-slots"><IslandSample settings={{...appearance,rightOfRobo:step?'Battery':'Nothing'}}
    langCode={langCode} expanded={false} numberFontIndex={0}/></div>;
}
export function FocusPauseScene({appearance,langCode,step}){
  return <RealIslandShowcaseHost langCode={langCode}>
    <RealExpandedIsland {...appearance} langCode={langCode} blinkingEnabled={false}
      overlay={<GuardPrompt appLabel="YouTube" secondsLeft={step?0:5} totalSec={5} leaveMin={15} langCode={langCode}/>}/>
  </RealIslandShowcaseHost>;
}
export function GameHideScene(p){return <GameScene {...p}/>}
export function ClockStyleScene(p){return <ControlCenterClockAppsScene {...p} step={2+p.step}/>}
export function AlertStackScene(p){return <NotesCanvasPeekScene {...p} step={1+p.step}/>}
export function QuickVolumeScene(p){return <ControlCenterClockAppsScene {...p}/>}
export function AppsViewScene(p){return <ControlCenterClockAppsScene {...p} step={p.step?4:2}/>}
export function ChatReturnScene(p){return <ChatScene {...p}/>}

export function RecentJobsScene(p){return <AgentScene {...p}/>}

export function LightClipsScene({appearance,langCode,step}){
  const tr = langCode === 'tr';
  const clips = [{id:'agenda', time:'09:40', text:tr?'Toplantı gündemi':'Meeting agenda'}];
  if (step) clips.unshift({id:'plan', time:'09:41', text:tr?'Cuma günü sunumu paylaş':'Share the slides on Friday'});
  return <RealIslandShowcaseHost langCode={langCode}>
    <RealExpandedIsland activeTab="clips" {...appearance} langCode={langCode}>
      <ClipsTabView clips={clips} clipsFilter="all" t={createTranslator(langCode)}/>
    </RealExpandedIsland>
  </RealIslandShowcaseHost>;
}



