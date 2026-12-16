/**
 * The conversation shown in the assistant panel: questions, answers as they stream in, the
 * progress lines of what the assistant looked at, the changes it proposes (applied or declined
 * by the person), stopping, starting a new chat and opening a saved one. It lives with the
 * header button, so closing the panel keeps the chat (and an answer still being written).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantAttachment, AssistantChangeResult, AssistantEvent, AssistantPreviewRequest, AssistantProposalStatus, AssistantProposalView } from "@config-platform/schema";
import { askAssistant, decideProposal } from "./assistant-api";
import { newChatId } from "./assistant-chats-api";
import { settle } from "./chat-storage";

export interface ProposalState {
  proposal: AssistantProposalView;
  status: AssistantProposalStatus;
  results?: AssistantChangeResult[];
  /** The person's answer is on its way to the server */
  sending?: boolean;
  error?: string;
}

/** An answer in the order it came: text, and proposals between the text */
export type TurnPart = { kind: "text"; text: string } | { kind: "proposal"; id: string };

export interface ChatTurn {
  role: "user" | "assistant";
  /** The whole text (sent back as history with the next question) */
  text: string;
  /** What the assistant looked at while answering ("Counting Orders") */
  steps: string[];
  parts: TurnPart[];
  proposals: Record<string, ProposalState>;
  /** Files that came with a question */
  attachments?: AssistantAttachment[];
  /** Pictures of drawings the assistant looked at (data URLs; not saved with the chat) */
  previews?: string[];
  error?: string;
  /** Still being written */
  pending?: boolean;
  /** Stopped by the person before it was finished */
  stopped?: boolean;
}

type Ask = typeof askAssistant;
type Decide = typeof decideProposal;

export interface ChatOptions {
  decide?: Decide;
  /** Called after changes were applied, so the screens show them */
  onChanged?: () => void;
  /** The assistant wants to see a drawing: draw it and send the picture back */
  onPreview?: (request: AssistantPreviewRequest) => void;
}

/** The question sent when someone sends files without writing anything */
export const FILES_ONLY = "Have a look at the attached files.";

const newTurn = (role: ChatTurn["role"], text = "", pending = false): ChatTurn => ({ role, text, steps: [], parts: [], proposals: {}, ...(pending ? { pending } : {}) });

function addText(turn: ChatTurn, text: string): ChatTurn {
  const last = turn.parts.at(-1);
  const parts: TurnPart[] = last?.kind === "text" ? [...turn.parts.slice(0, -1), { kind: "text", text: last.text + text }] : [...turn.parts, { kind: "text", text }];
  return { ...turn, text: turn.text + text, parts };
}

const setProposal = (turn: ChatTurn, id: string, change: (p: ProposalState) => ProposalState): ChatTurn =>
  turn.proposals[id] ? { ...turn, proposals: { ...turn.proposals, [id]: change(turn.proposals[id]) } } : turn;

export function useAssistantChat(screen: string, ask: Ask = askAssistant, options: ChatOptions = {}) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [chatId, setChatId] = useState(newChatId);
  const running = useRef<AbortController | null>(null);
  /** Raised when another chat is shown, so a stopped answer can't write into it */
  const generation = useRef(0);
  const busy = turns.some((t) => t.pending);
  const { decide = decideProposal, onChanged, onPreview } = options;

  const updateLast = (change: (turn: ChatTurn) => ChatTurn) =>
    setTurns((all) => {
      const last = all.at(-1);
      return last ? [...all.slice(0, -1), change(last)] : all;
    });
  const updateProposal = (id: string, change: (p: ProposalState) => ProposalState) => setTurns((all) => all.map((t) => setProposal(t, id, change)));

  const send = useCallback(
    async (question: string, attachments: AssistantAttachment[] = []) => {
      const text = question.trim() || (attachments.length ? FILES_ONLY : "");
      if (!text || running.current) return;
      const history = turns
        .filter((t) => !t.error && !t.stopped && t.text)
        .map((t) => ({ role: t.role, content: t.text, ...(t.attachments?.length ? { attachments: t.attachments.map((a) => a.id) } : {}) }));
      const controller = new AbortController();
      running.current = controller;
      // Another chat opened meanwhile: this answer no longer belongs on screen
      const gen = generation.current;
      const update = (change: (turn: ChatTurn) => ChatTurn) => {
        if (generation.current === gen) updateLast(change);
      };
      const asked: ChatTurn = { ...newTurn("user", text), ...(attachments.length ? { attachments } : {}) };
      setTurns((all) => [...all, asked, newTurn("assistant", "", true)]);
      const onEvent = (event: AssistantEvent) => {
        switch (event.type) {
          case "text":
            return update((t) => addText(t, event.text));
          case "step":
            return update((t) => ({ ...t, steps: [...t.steps, event.text] }));
          case "error":
            return update((t) => ({ ...t, error: event.message }));
          case "proposal": {
            const { proposal } = event;
            return update((t) => ({ ...t, parts: [...t.parts, { kind: "proposal", id: proposal.id }], proposals: { ...t.proposals, [proposal.id]: { proposal, status: "pending" } } }));
          }
          case "proposal-result":
            updateProposal(event.id, (p) => ({ ...p, status: event.status, results: event.results, sending: false }));
            if (event.status === "applied" || event.status === "failed") onChanged?.();
            return;
          case "preview":
            onPreview?.(event.request);
            return;
          default:
            return; // "ping" keeps the connection open; "done" needs nothing
        }
      };
      try {
        const latest = { role: "user" as const, content: text, ...(attachments.length ? { attachments: attachments.map((a) => a.id) } : {}) };
        await ask({ messages: [...history.slice(-30), latest], screen }, onEvent, controller.signal);
      } catch (err) {
        if (!controller.signal.aborted) {
          update((t) => ({ ...t, error: err instanceof Error ? err.message : "The assistant couldn't answer." }));
        }
      } finally {
        if (running.current === controller) running.current = null;
        update((t) => settle({ ...t, pending: false, stopped: controller.signal.aborted }));
      }
    },
    [turns, screen, ask, onChanged, onPreview],
  );

  /** A picture of a drawing the assistant looked at, shown with the answer being written */
  const addPreview = useCallback((picture: string) => {
    updateLast((t) => (t.role === "assistant" && t.pending ? { ...t, previews: [...(t.previews ?? []), picture] } : t));
  }, []);

  /** The person applies or declines a proposal */
  const answer = useCallback(
    async (id: string, apply: boolean) => {
      updateProposal(id, (p) => ({ ...p, sending: true, error: undefined }));
      try {
        await decide(id, apply);
        updateProposal(id, (p) => (p.status === "pending" ? { ...p, status: apply ? "approved" : "declined", sending: false } : { ...p, sending: false }));
      } catch (err) {
        updateProposal(id, (p) => ({ ...p, sending: false, error: err instanceof Error ? err.message : "That didn't work; try again." }));
      }
    },
    [decide],
  );

  const stop = useCallback(() => running.current?.abort(), []);

  /** Starts a fresh chat (the one before stays saved) */
  const show = useCallback((id: string, shown: ChatTurn[]) => {
    generation.current++;
    running.current?.abort();
    running.current = null;
    setChatId(id);
    setTurns(shown);
  }, []);
  const newChat = useCallback(() => show(newChatId(), []), [show]);

  /** Shows a saved chat, to read it or carry on with it */
  const openChat = useCallback((id: string, saved: ChatTurn[]) => show(id, saved), [show]);

  // Leaving the app stops an answer that is still being written (closing the panel doesn't)
  useEffect(() => () => running.current?.abort(), []);

  return { chatId, turns, busy, send, answer, stop, newChat, openChat, addPreview };
}

export type AssistantChatState = ReturnType<typeof useAssistantChat>;
