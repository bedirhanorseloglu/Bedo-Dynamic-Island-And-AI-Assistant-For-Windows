import React from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { wardrobeState } from '../../wardrobe/wardrobeState.mjs';
import {
  bucketSessionsByDate,
  filterChatSessions,
  groupChatSessions,
  resolveAvailableProviders,
} from '../../chat/chatHistoryModel.mjs';
import ChatHistorySidebar from '../chat-history/ChatHistorySidebar';
import ChatHistoryWelcome from '../chat-history/ChatHistoryWelcome';
import ChatHistoryThread from '../chat-history/ChatHistoryThread';
import '../chat-history/chat-history.css';

export default function BedoChatPage({
  settings,
  langCode,
  locale,
  bedoChatHistory,
  setBedoChatHistory,
  chatComposerText,
  setChatComposerText,
  chatHistoryFilter,
  setChatHistoryFilter,
  chatHistorySearch,
  setChatHistorySearch,
  chatPendingUserText,
  setChatPendingUserText,
  chatProviderChoice,
  setChatProviderChoice,
  chatResearchState,
  chatSendError,
  setChatSendError,
  chatSending,
  setChatSending,
  chatStreamingReply,
  setChatStreamingReply,
  chatThreadScrollRef,
  confirmClearChat,
  setConfirmClearChat,
  copiedChatId,
  setCopiedChatId,
  expandedChatIds,
  setExpandedChatIds,
  isNewChatDraft,
  setIsNewChatDraft,
  selectedChatSessionId,
  setSelectedChatSessionId,
}) {
  const isTr = langCode === 'tr';
  const { appearance: resolvedRobo } = wardrobeState(settings);

  const allSessions = groupChatSessions(bedoChatHistory, langCode);
  const visibleSessions = filterChatSessions(allSessions, {
    query: chatHistorySearch,
    filter: chatHistoryFilter,
  });
  const groupedBuckets = bucketSessionsByDate(visibleSessions, langCode);

  const activeSession = isNewChatDraft
    ? null
    : allSessions.find((s) => s.id === selectedChatSessionId) || null;

  const showWelcomeCanvas = (isNewChatDraft || !activeSession) && !chatSending;

  const activeMessages = activeSession?.items ?? [];

  const {
    available: availableProviders,
    effectiveProvider,
    effectiveLabel: effectiveProviderLabel,
  } = resolveAvailableProviders(settings, chatProviderChoice);

  const cycleProvider = () => {
    if (availableProviders.length <= 1) return;
    const idx = availableProviders.findIndex((p) => p.id === effectiveProvider);
    const next = availableProviders[(idx + 1) % availableProviders.length];
    setChatProviderChoice(next.id);
  };

  const handleStartNewSession = async () => {
    setChatSendError('');
    setIsNewChatDraft(true);
    try {
      const res = await window.twocode?.newBedoChatSession?.();
      if (res?.sessionId) setSelectedChatSessionId(res.sessionId);
    } catch {}
  };

  const handleSelectSession = async (sessionId) => {
    setChatSendError('');
    setIsNewChatDraft(false);
    setSelectedChatSessionId(sessionId);
    try {
      await window.twocode?.selectBedoChatSession?.(sessionId);
    } catch {}
  };

  const handleDeleteSession = async (e, sessionId) => {
    e?.stopPropagation?.();
    try {
      const res = await window.twocode?.deleteBedoChatSession?.(sessionId);
      if (Array.isArray(res?.history)) setBedoChatHistory(res.history);
      else setBedoChatHistory((prev) => prev.filter((item) => item.sessionId !== sessionId));
      if (selectedChatSessionId === sessionId) {
        setSelectedChatSessionId(null);
        setIsNewChatDraft(true);
      }
    } catch {}
  };

  const handleSendFromStudio = async (overrideText) => {
    const text = String(overrideText ?? chatComposerText).trim();
    if (!text || chatSending) return;
    setChatSendError('');
    setChatComposerText('');

    let targetSid = activeSession?.id || null;
    if (showWelcomeCanvas || !targetSid) {
      targetSid = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setSelectedChatSessionId(targetSid);
      setIsNewChatDraft(false);
    }
    setChatPendingUserText(text);
    setChatStreamingReply('');
    setChatSending(true);

    try {
      const res = await window.twocode?.askRobo?.({
        question: text,
        provider: effectiveProvider,
        sessionId: targetSid,
      });
      if (res?.error) {
        setChatSendError(res.error);
      } else {
        setIsNewChatDraft(false);
        if (targetSid) setSelectedChatSessionId(targetSid);
        const fresh = await window.twocode?.getBedoChatHistory?.();
        if (Array.isArray(fresh)) setBedoChatHistory(fresh);
        setTimeout(() => {
          const el = chatThreadScrollRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        }, 40);
      }
    } catch (err) {
      setChatSendError(err?.message || (isTr ? 'Mesaj gönderilemedi.' : 'Could not send message.'));
    } finally {
      setChatPendingUserText('');
      setChatStreamingReply('');
      setChatSending(false);
    }
  };

  const handleCopyChat = (entry) => {
    const textToCopy = entry.assistantText || entry.userText || '';
    if (!textToCopy) return;
    try {
      navigator.clipboard?.writeText?.(textToCopy);
    } catch {}
    setCopiedChatId(entry.id);
    setTimeout(() => {
      setCopiedChatId((curr) => (curr === entry.id ? null : curr));
    }, 1500);
  };

  const handleDeleteChat = async (id) => {
    try {
      const res = await window.twocode?.deleteBedoChatEntry?.(id);
      if (Array.isArray(res?.history)) setBedoChatHistory(res.history);
      else setBedoChatHistory((prev) => prev.filter((item) => item.id !== id));
    } catch {}
  };

  const handleClearAllChats = async () => {
    if (!confirmClearChat) {
      setConfirmClearChat(true);
      setTimeout(() => setConfirmClearChat(false), 3500);
      return;
    }
    setConfirmClearChat(false);
    try {
      await window.twocode?.clearBedoChatHistory?.();
      setBedoChatHistory([]);
      setSelectedChatSessionId(null);
      setIsNewChatDraft(true);
    } catch {}
  };

  const handleToggleExpand = (entryId) => {
    setExpandedChatIds((prev) => ({
      ...prev,
      [entryId]: !prev[entryId],
    }));
  };

  return (
    <div className="settings-page-body ch-page" style={resolvedRobo.cssVars}>
      <MotionConfig reducedMotion="user">
        <div className="ch-shell">
          <ChatHistorySidebar
            langCode={langCode}
            locale={locale}
            totalSessionCount={allSessions.length}
            groupedBuckets={groupedBuckets}
            activeSessionId={activeSession?.id || null}
            isWelcomeActive={showWelcomeCanvas}
            searchQuery={chatHistorySearch}
            activeFilter={chatHistoryFilter}
            confirmClear={confirmClearChat}
            onSearchChange={setChatHistorySearch}
            onFilterChange={setChatHistoryFilter}
            onNewChat={handleStartNewSession}
            onSelectSession={handleSelectSession}
            onDeleteSession={handleDeleteSession}
            onClearAll={handleClearAllChats}
          />

          <section className="ch-stage">
            <div className="ch-stage-ambient" aria-hidden="true" />

            <AnimatePresence mode="wait" initial={false}>
              {showWelcomeCanvas ? (
                <ChatHistoryWelcome
                  key="ch-welcome"
                  langCode={langCode}
                  userName={settings.userName}
                  resolvedRobo={resolvedRobo}
                  composerValue={chatComposerText}
                  chatSending={chatSending}
                  chatSendError={chatSendError}
                  availableProviders={availableProviders}
                  effectiveProviderLabel={effectiveProviderLabel}
                  onCycleProvider={cycleProvider}
                  onComposerChange={setChatComposerText}
                  onSend={() => handleSendFromStudio()}
                  onCaptureScreen={() => window.twocode?.startBedoBuddy?.()}
                  onSelectQuickPrompt={(promptText) => handleSendFromStudio(promptText)}
                />
              ) : (
                <ChatHistoryThread
                  key={`ch-thread-${activeSession?.id || 'live'}`}
                  langCode={langCode}
                  locale={locale}
                  resolvedRobo={resolvedRobo}
                  session={activeSession}
                  messages={activeMessages}
                  scrollRef={chatThreadScrollRef}
                  chatSending={chatSending}
                  pendingUserText={chatPendingUserText}
                  streamingReply={chatStreamingReply}
                  researchState={chatResearchState}
                  copiedChatId={copiedChatId}
                  expandedChatIds={expandedChatIds}
                  composerValue={chatComposerText}
                  chatSendError={chatSendError}
                  availableProviders={availableProviders}
                  effectiveProviderLabel={effectiveProviderLabel}
                  onCycleProvider={cycleProvider}
                  onComposerChange={setChatComposerText}
                  onSend={() => handleSendFromStudio()}
                  onCaptureScreen={() => window.twocode?.startBedoBuddy?.()}
                  onCopyEntry={handleCopyChat}
                  onDeleteEntry={handleDeleteChat}
                  onToggleExpand={handleToggleExpand}
                />
              )}
            </AnimatePresence>
          </section>
        </div>
      </MotionConfig>
    </div>
  );
}
