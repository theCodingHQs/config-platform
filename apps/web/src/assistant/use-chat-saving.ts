/**
 * Saves the open chat on the server as the conversation goes (shortly after each change, and at
 * once when another chat is opened), so closing the panel or the browser loses nothing.
 */
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ASSISTANT_CHATS_KEY, saveChat } from "./assistant-chats-api";
import { chatTitle, forStorage, rememberChat } from "./chat-storage";
import type { ChatTurn } from "./use-assistant-chat";

interface Snapshot {
  chatId: string;
  turns: ChatTurn[];
}

export function useChatSaving(chatId: string, turns: ChatTurn[], save = saveChat, delayMs = 800) {
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<Snapshot>({ chatId, turns });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** What was saved last per chat, so an unchanged chat isn't sent again */
  const saved = useRef(new Map<string, string>());

  const saveNow = async ({ chatId: id, turns: shown }: Snapshot) => {
    if (!shown.length) return;
    const stored = forStorage(shown);
    const body = JSON.stringify(stored);
    if (saved.current.get(id) === body) return;
    saved.current.set(id, body);
    try {
      await save(id, { title: chatTitle(shown), turns: stored });
      rememberChat(id);
      setProblem(null);
      void queryClient.invalidateQueries({ queryKey: ASSISTANT_CHATS_KEY });
    } catch (err) {
      saved.current.delete(id);
      setProblem(err instanceof Error ? `This chat isn't saved: ${err.message}` : "This chat isn't saved.");
    }
  };

  useEffect(() => {
    latest.current = { chatId, turns };
    if (!turns.length) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void saveNow(latest.current);
    }, delayMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, turns]);

  // Another chat is shown (or the app closes): save this one now instead of waiting
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      void saveNow(latest.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chatId],
  );

  /** A chat just opened from the server: no need to save it again until it changes */
  const opened = (id: string, shown: ChatTurn[]) => saved.current.set(id, JSON.stringify(forStorage(shown)));

  return { problem, opened };
}
