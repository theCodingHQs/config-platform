/**
 * The person's saved chats: search, pinned chats first, then the latest by day. A chat opens on
 * click; pin keeps it for good, delete asks once more. The latest ASSISTANT_CHAT_LIMITS.recent
 * chats are kept on their own; older unpinned ones make room for new ones.
 */
import React, { useMemo, useState } from "react";
import { MessageSquare, Pin, PinOff, Search, SquarePen, Trash2 } from "lucide-react";
import { ASSISTANT_CHAT_LIMITS, type AssistantChatSummary } from "@config-platform/schema";

export interface ChatHistoryProps {
  chats: AssistantChatSummary[];
  loading: boolean;
  error: string | null;
  activeId: string;
  onOpen(id: string): void;
  onNew(): void;
  onPin(id: string, pinned: boolean): void;
  onDelete(id: string): void;
}

const DAY = 86_400_000;

/** Which group a chat goes in, by when it was last used */
export function dayGroup(updatedAt: string, now = Date.now()): string {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const t = new Date(updatedAt).getTime();
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - DAY) return "Yesterday";
  if (t >= startOfToday - 6 * DAY) return "Previous 7 days";
  return "Older";
}

/** "now", "5 min", "3 h", "12 Nov" */
export function when(updatedAt: string, now = Date.now()): string {
  const ms = now - new Date(updatedAt).getTime();
  if (ms < 60_000) return "now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min`;
  if (ms < DAY) return `${Math.floor(ms / 3_600_000)} h`;
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date(updatedAt));
}

function Row({ chat, active, onOpen, onPin, onDelete }: Readonly<{ chat: AssistantChatSummary; active: boolean } & Pick<ChatHistoryProps, "onOpen" | "onPin" | "onDelete">>) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <li className="asst-history-row asst-history-confirm">
        <span>Delete “{chat.title}”?</span>
        <button type="button" className="asst-chip asst-chip-danger" onClick={() => onDelete(chat.id)}>
          Delete
        </button>
        <button type="button" className="asst-chip" onClick={() => setConfirming(false)}>
          Keep
        </button>
      </li>
    );
  }
  return (
    <li className={`asst-history-row${active ? " is-active" : ""}`}>
      <button type="button" className="asst-history-open" onClick={() => onOpen(chat.id)} aria-current={active ? "true" : undefined}>
        {chat.pinned ? <Pin size={13} className="asst-history-pin" aria-label="Pinned" /> : <MessageSquare size={13} aria-hidden="true" />}
        <span className="asst-history-title">{chat.title}</span>
        <span className="asst-history-when">{when(chat.updatedAt)}</span>
      </button>
      <span className="asst-history-actions">
        <button
          type="button"
          className="asst-icon-btn"
          onClick={() => onPin(chat.id, !chat.pinned)}
          title={chat.pinned ? "Unpin" : "Pin: keep this chat for good"}
          aria-label={chat.pinned ? `Unpin ${chat.title}` : `Pin ${chat.title}`}
        >
          {chat.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
        <button type="button" className="asst-icon-btn" onClick={() => setConfirming(true)} title="Delete" aria-label={`Delete ${chat.title}`}>
          <Trash2 size={14} />
        </button>
      </span>
    </li>
  );
}

export function ChatHistory({ chats, loading, error, activeId, onOpen, onNew, onPin, onDelete }: Readonly<ChatHistoryProps>) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = q ? chats.filter((c) => c.title.toLowerCase().includes(q)) : chats;
    const out = new Map<string, AssistantChatSummary[]>();
    for (const chat of shown) {
      const group = chat.pinned ? "Pinned" : dayGroup(chat.updatedAt);
      out.set(group, [...(out.get(group) ?? []), chat]);
    }
    return [...out.entries()];
  }, [chats, query]);

  return (
    <nav className="asst-history" aria-label="Saved chats">
      <button type="button" className="asst-new-chat" onClick={onNew}>
        <SquarePen size={15} /> New chat
      </button>
      <label className="asst-search">
        <Search size={14} aria-hidden="true" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats" aria-label="Search chats" />
      </label>
      <div className="asst-history-scroll">
        {loading && <p className="asst-history-note">Loading…</p>}
        {error && (
          <p className="asst-history-note asst-text-danger" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && groups.length === 0 && <p className="asst-history-note">{query ? "No chat matches." : "Your chats will show here."}</p>}
        {groups.map(([group, items]) => (
          <section key={group} className="asst-history-group" aria-label={group}>
            <h3>{group}</h3>
            <ul>
              {items.map((chat) => (
                <Row key={chat.id} chat={chat} active={chat.id === activeId} onOpen={onOpen} onPin={onPin} onDelete={onDelete} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="asst-history-foot">
        Your latest {ASSISTANT_CHAT_LIMITS.recent} chats are kept. Pin a chat to keep it for good (up to {ASSISTANT_CHAT_LIMITS.pinned}).
      </p>
    </nav>
  );
}
