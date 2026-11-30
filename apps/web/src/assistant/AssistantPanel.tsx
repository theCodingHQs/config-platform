/**
 * The assistant, as a floating panel on the right of Studio or full screen with the saved chats
 * beside the conversation. It shows the conversation, what the assistant worked through, the
 * changes it proposes (nothing changes until the person applies them) and whether Claude is ready.
 * Closing it keeps the chat; Esc leaves full screen, or closes the panel.
 */
import React, { useEffect, useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import { ASSISTANT_FILE_LIMITS, type AssistantStatus } from "@config-platform/schema";
import type { AssistantChatState } from "./use-assistant-chat";
import { usePendingFiles } from "./use-pending-files";
import { useChatHistory } from "./use-chat-history";
import { chatTitle } from "./chat-storage";
import { ChatHistory } from "./ChatHistory";
import { Conversation } from "./Conversation";
import { Composer } from "./Composer";
import { PanelHeader, type AssistantView } from "./PanelHeader";
import { AssistantMark } from "./TurnView";
import "./assistant.css";
import "./assistant-messages.css";
import "./assistant-history.css";

/** From this many messages on, a hint says a new chat is cheaper for a new topic */
const LONG_CHAT = 24;

interface Props {
  status: AssistantStatus | undefined;
  chat: AssistantChatState;
  /** Why the chat couldn't be saved or opened, if so */
  problem: string | null;
  view: AssistantView;
  onView(view: AssistantView): void;
  onClose(): void;
  /** Opens a saved chat */
  onOpenSaved(id: string): void;
}

export function AssistantPanel({ status, chat, problem, view, onView, onClose, onOpenSaved }: Readonly<Props>) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const full = view === "full";
  // The saved chats as a sheet over the conversation (in the panel, or full screen on a phone)
  const sheet = historyOpen;
  const history = useChatHistory(full || historyOpen);
  const { turns, busy } = chat;
  const root = useRef<HTMLElement>(null);
  const files = usePendingFiles(chat.chatId);
  const [dragging, setDragging] = useState(false);
  const filesInChat = turns.reduce((n, t) => n + (t.attachments?.length ?? 0), 0);

  // Esc (while working in the assistant): leave full screen, or close the panel
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      if (full) onView("panel");
      else onClose();
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [full, onView, onClose]);

  const historyList = (
    <ChatHistory
      chats={history.chats}
      loading={history.loading}
      error={history.loadError ?? history.problem}
      activeId={chat.chatId}
      onOpen={(id) => {
        setHistoryOpen(false);
        if (id !== chat.chatId) onOpenSaved(id);
      }}
      onNew={() => {
        setHistoryOpen(false);
        chat.newChat();
      }}
      onPin={history.pin}
      onDelete={(id) => {
        history.remove(id);
        if (id === chat.chatId) chat.newChat();
      }}
    />
  );

  let note: React.ReactNode;
  if (turns.length >= LONG_CHAT) {
    note = (
      <>
        Long chat: each question re-reads it, so it costs a little more.{" "}
        <button type="button" className="asst-link" onClick={chat.newChat}>
          Start a new chat
        </button>{" "}
        for a new topic.
      </>
    );
  } else if (filesInChat > ASSISTANT_FILE_LIMITS.perChat) {
    note = `Only the ${ASSISTANT_FILE_LIMITS.perChat} newest files in this chat go with each question.`;
  }

  return (
    <aside className={`asst-root is-${view}`} aria-label="Assistant" ref={root}>
      {full && (
        <div className="asst-sidebar">
          <div className="asst-brand">
            <AssistantMark />
            <strong>Assistant</strong>
          </div>
          {historyList}
        </div>
      )}
      <section
        className="asst-main"
        onDragOver={(e) => {
          if (sheet || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          if (sheet || !e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          files.add(Array.from(e.dataTransfer.files));
        }}
      >
        {dragging && (
          <div className="asst-drop" aria-hidden="true">
            <Paperclip size={22} />
            Drop to attach
          </div>
        )}
        <PanelHeader
          status={status}
          view={view}
          title={turns.length ? chatTitle(turns) : null}
          historyOpen={historyOpen}
          onHistory={() => setHistoryOpen((o) => !o)}
          onNew={chat.newChat}
          onView={onView}
          onClose={onClose}
        />
        {status?.problem && (
          <div className="asst-banner" role="alert">
            {status.problem}
          </div>
        )}
        {problem && <div className="asst-banner is-quiet">{problem}</div>}
        {sheet ? (
          <div className="asst-sheet">{historyList}</div>
        ) : (
          <>
            <Conversation turns={turns} onAnswer={(id, apply) => void chat.answer(id, apply)} onSuggest={(prompt) => void chat.send(prompt)} />
            <Composer
              busy={busy}
              files={files}
              onSend={(text, attachments) => void chat.send(text, attachments)}
              onStop={chat.stop}
              focusKey={`${chat.chatId}-${view}`}
              note={note}
            />
          </>
        )}
      </section>
    </aside>
  );
}
