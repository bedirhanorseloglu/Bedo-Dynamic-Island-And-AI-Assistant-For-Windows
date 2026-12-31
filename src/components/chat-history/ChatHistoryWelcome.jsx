import React from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark';
import { getQuickPrompts, getWelcomeGreeting } from '../../chat/chatHistoryModel.mjs';
import ChatHistoryComposer from './ChatHistoryComposer';

const EASE_APPLE = [0.22, 1, 0.36, 1];
const SPRING_SOFT = { type: 'spring', stiffness: 380, damping: 32, mass: 0.9 };

export default function ChatHistoryWelcome({
  langCode = 'tr',
  userName = '',
  resolvedRobo,
  composerValue = '',
  chatSending = false,
  chatSendError = '',
  availableProviders = [],
  effectiveProviderLabel = 'Gemini',
  onCycleProvider,
  onComposerChange,
  onSend,
  onCaptureScreen,
  onSelectQuickPrompt,
}) {
  const greeting = getWelcomeGreeting(userName, langCode);
  const quickPrompts = getQuickPrompts(langCode);

  return (
    <motion.div
      className="ch-welcome"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: EASE_APPLE }}
    >
      <div className="ch-welcome-inner">
        {/* Personalized Bedo Optical Emblem */}
        <motion.div
          className="ch-welcome-emblem-wrap"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SPRING_SOFT}
        >
          <div className="ch-welcome-emblem">
            <BedoLogoMark variant="wardrobe" size={144} appearance={resolvedRobo} />
          </div>
        </motion.div>

        {/* Crisp Apple Typography */}
        <motion.div
          className="ch-welcome-copy"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05, ease: EASE_APPLE }}
        >
          <h2>{greeting}</h2>
        </motion.div>

        {/* Hero Liquid Glass Composer */}
        <motion.div
          className="ch-welcome-composer-slot"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.1, ease: EASE_APPLE }}
        >
          <ChatHistoryComposer
            variant="hero"
            langCode={langCode}
            value={composerValue}
            disabled={chatSending}
            error={chatSendError}
            availableProviders={availableProviders}
            effectiveProviderLabel={effectiveProviderLabel}
            onCycleProvider={onCycleProvider}
            onChange={onComposerChange}
            onSend={onSend}
            onCaptureScreen={onCaptureScreen}
          />
        </motion.div>

        {/* Quiet Quick-Start Prompts */}
        <motion.div
          className="ch-quick-prompts"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.16, ease: EASE_APPLE }}
        >
          {quickPrompts.map((item) => (
            <motion.button
              key={item.id}
              type="button"
              className="ch-quick-chip"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onSelectQuickPrompt?.(item.prompt)}
            >
              <span>{item.label}</span>
              <ArrowUpRight size={12} strokeWidth={2} className="ch-quick-chip-arrow" />
            </motion.button>
          ))}
        </motion.div>
      </div>
    </motion.div>
  );
}
