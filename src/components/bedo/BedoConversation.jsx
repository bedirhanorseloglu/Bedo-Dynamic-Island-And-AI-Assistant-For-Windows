import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import BedoProgress from './BedoProgress';
import RoboMarkdown from '../../RoboMarkdown';
import { conversationLevel } from '../../bedo/voiceScale.mjs';

const weights = [0.12, 0.35, 0.7, 1, 0.48, 0.82, 0.56, 0.26, 0.1];

export default function BedoConversation({
  langCode, userTranscript, sendSeq, reply, isThinking, researchState, isStreaming,
  replyScrollRef, autoScrollPinnedRef, micLevel, documentVisible, listening,
}) {
  const reduced = useReducedMotion();
  const moving = documentVisible && !reduced;
  const level = conversationLevel(micLevel, moving);
  const phase = reply ? 'reply' : researchState?.phase ? 'research'
    : isThinking ? 'thinking' : listening ? 'listening' : null;
  return (
    <motion.div
      role="region" aria-label={langCode === 'tr' ? 'Sohbet' : 'Conversation'}
      className="bedo-v2-feed"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? undefined : { opacity: 0, y: -6 }}
      transition={{ duration: 0.2 }}
    >
      {userTranscript && (
        <motion.div
          key={sendSeq}
          className="bedo-v2-user-pill"
          initial={reduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
        >
          <span className="conversation-author">{langCode === 'tr' ? 'Siz' : 'You'}</span>
          <p>{userTranscript}</p>
        </motion.div>
      )}
      {phase && (
        <div
          ref={replyScrollRef}
          data-phase={phase}
          data-moving={Boolean(moving)}
          className="bedo-v2-reply-scroll"
          onScroll={(e) => {
            const el = e.currentTarget;
            const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            autoScrollPinnedRef.current = distFromBottom <= 24;
          }}
        >
          {phase === 'listening' ? (
              <div className="conversation-wave" aria-hidden="true" data-active={moving}>
                {weights.map((weight, i) => <i key={i} style={{ transform: 'scaleY(' + (0.17 + weight * level * .83) + ')' }} />)}
              </div>
            ) : reply ? (
            <div key={sendSeq} className={`bedo-v2-reply-stream-wrap ${isStreaming ? 'is-streaming' : ''}`}>
              <RoboMarkdown content={reply} />
            </div>
          ) : researchState && researchState.phase ? (
            <div className="conversation-research">
              <BedoProgress active={documentVisible}>
                {researchState.phase === 'planning'
                  ? (langCode === 'tr' ? 'Düşünüyor' : 'Thinking')
                  : researchState.phase === 'searching'
                    ? (langCode === 'tr' ? 'Web taranıyor' : 'Searching web')
                    : researchState.phase === 'reading'
                      ? (langCode === 'tr'
                          ? `Kaynaklar okunuyor${researchState.readableTotal ? ` · ${researchState.readCount || 0}/${researchState.readableTotal}` : ''}`
                          : `Reading sources${researchState.readableTotal ? ` · ${researchState.readCount || 0}/${researchState.readableTotal}` : ''}`)
                      : (langCode === 'tr' ? 'Yanıt yazılıyor' : 'Writing response')}
              </BedoProgress>
              {Array.isArray(researchState.domains) && researchState.domains.length > 0 && (
                <span className="bedo-v2-research-chips">
                  {researchState.domains.slice(0, 3).map((d) => (
                    <i key={d} className="bedo-v2-domain-pill">{d}</i>
                  ))}
                </span>
              )}
            </div>
          ) : (
            <BedoProgress active={documentVisible}>{langCode === 'tr' ? 'Düşünüyor' : 'Thinking'}</BedoProgress>
          )}
        </div>
      )}
    </motion.div>
  );
}
