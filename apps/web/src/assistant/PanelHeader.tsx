/**
 * The top of the assistant: what is open, whether Claude is ready, and the buttons for the saved
 * chats, a new chat, full screen and closing.
 */
import React from "react";
import { History, Maximize2, Minimize2, SquarePen, X } from "lucide-react";
import type { AssistantStatus } from "@config-platform/schema";
import { AssistantMark } from "./TurnView";

export type AssistantView = "panel" | "full";

interface Props {
  status: AssistantStatus | undefined;
  view: AssistantView;
  /** The open chat's title, once it has one */
  title: string | null;
  historyOpen: boolean;
  onHistory(): void;
  onNew(): void;
  onView(view: AssistantView): void;
  onClose(): void;
}

export function PanelHeader({ status, view, title, historyOpen, onHistory, onNew, onView, onClose }: Readonly<Props>) {
  const full = view === "full";
  return (
    <header className="asst-header">
      {!full && <AssistantMark />}
      <div className="asst-header-title">
        <strong>{full ? (title ?? "New chat") : "Assistant"}</strong>
        <span className="asst-header-status">
          <i className={status?.problem ? "asst-dot is-warning" : "asst-dot"} aria-hidden="true" />
          {status?.problem ? "Needs attention" : (status?.model ?? "Ready")}
        </span>
      </div>
      {/* Full screen shows the saved chats beside the conversation (except on narrow screens) */}
      <button
        type="button"
        className={`asst-icon-btn asst-panel-only${historyOpen ? " is-on" : ""}`}
        onClick={onHistory}
        title="Saved chats"
        aria-label="Saved chats"
        aria-pressed={historyOpen}
      >
        <History size={16} />
      </button>
      <button type="button" className="asst-icon-btn asst-panel-only" onClick={onNew} title="New chat" aria-label="New chat">
        <SquarePen size={16} />
      </button>
      <button
        type="button"
        className="asst-icon-btn"
        onClick={() => onView(full ? "panel" : "full")}
        title={full ? "Back to the side panel (Esc)" : "Full screen"}
        aria-label={full ? "Leave full screen" : "Full screen"}
      >
        {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
      <button type="button" className="asst-icon-btn" onClick={onClose} title="Close (the chat is kept)" aria-label="Close assistant">
        <X size={17} />
      </button>
    </header>
  );
}
