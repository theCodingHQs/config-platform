/**
 * Turning the panel's conversation into a saved chat and back: its title, what is stored, how a
 * chat that was still running when it was saved is shown when opened again, and which chat was
 * open last (remembered in this browser).
 */
import { ASSISTANT_CHAT_LIMITS, type AssistantStoredTurn } from "@config-platform/schema";
import type { ChatTurn, ProposalState } from "./use-assistant-chat";

/** A chat's title: the start of its first question */
export function chatTitle(turns: ChatTurn[]): string {
  const first = turns.find((t) => t.role === "user")?.text.trim().split("\n")[0] ?? "";
  if (!first) return "New chat";
  return first.length > 80 ? `${first.slice(0, 77).trimEnd()}…` : first;
}

/** Biggest chat stored with every proposal's exact requests; above it, those details are left out */
const MAX_DETAILED_CHARS = 1_500_000;

function withoutDetails(turn: ChatTurn): ChatTurn {
  const proposals = Object.fromEntries(
    Object.entries(turn.proposals).map(([id, p]) => [id, { ...p, proposal: { ...p.proposal, changes: p.proposal.changes.map(({ body: _body, ...c }) => c) } }]),
  );
  return { ...turn, proposals };
}

/** What is saved: the latest turns, with the sending flags left out */
export function forStorage(turns: ChatTurn[]): AssistantStoredTurn[] {
  // Pictures of drawings the assistant looked at stay on screen only (they're large)
  const kept = turns.slice(-ASSISTANT_CHAT_LIMITS.turns).map(({ previews: _p, ...t }) => ({
    ...t,
    proposals: Object.fromEntries(Object.entries(t.proposals).map(([id, { sending: _s, ...p }]) => [id, p])),
  }));
  const detailed = JSON.stringify(kept).length <= MAX_DETAILED_CHARS;
  return (detailed ? kept : kept.map(withoutDetails)) as unknown as AssistantStoredTurn[];
}

/** When the answer ends, proposals still waiting can no longer be applied */
export function settle(turn: ChatTurn): ChatTurn {
  const proposals = Object.fromEntries(
    Object.entries(turn.proposals).map(([id, p]): [string, ProposalState] => {
      if (p.status === "pending") return [id, { ...p, status: "expired", sending: false }];
      if (p.status === "approved") return [id, { ...p, status: "failed", error: "The connection closed before the result arrived; check Studio for what was changed." }];
      return [id, p];
    }),
  );
  return { ...turn, proposals };
}

/** A saved chat as turns again; one that was still answering shows as stopped */
export function fromStorage(stored: AssistantStoredTurn[]): ChatTurn[] {
  return stored.map((t) => {
    const turn: ChatTurn = {
      role: t.role,
      text: t.text,
      steps: t.steps ?? [],
      parts: (t.parts as ChatTurn["parts"] | undefined) ?? (t.text ? [{ kind: "text", text: t.text }] : []),
      proposals: (t.proposals as unknown as ChatTurn["proposals"] | undefined) ?? {},
      ...(Array.isArray(t.attachments) && t.attachments.length ? { attachments: t.attachments as ChatTurn["attachments"] } : {}),
      ...(t.error ? { error: t.error } : {}),
      ...(t.stopped || t.pending ? { stopped: true } : {}),
    };
    return settle(turn);
  });
}

const LAST_CHAT_KEY = "assistant-last-chat";

export function rememberChat(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_CHAT_KEY, id);
    else localStorage.removeItem(LAST_CHAT_KEY);
  } catch {
    /* private window: the last chat just isn't reopened */
  }
}

export function lastChat(): string | null {
  try {
    return localStorage.getItem(LAST_CHAT_KEY);
  } catch {
    return null;
  }
}
