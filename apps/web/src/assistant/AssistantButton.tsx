/**
 * The header button that opens the assistant, shown only when the server has the assistant on
 * and this person may use it (Studio users). It holds the chat, so closing the panel keeps it
 * (an answer even goes on being written), and the last chat comes back after a reload. A dot on
 * the button says an answer is being written or changes wait for the person.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { fetchAssistantStatus } from "./assistant-api";
import { fetchChat } from "./assistant-chats-api";
import { fromStorage, lastChat, rememberChat } from "./chat-storage";
import { useAssistantChat } from "./use-assistant-chat";
import { useChatSaving } from "./use-chat-saving";
import { AssistantPanel } from "./AssistantPanel";
import type { AssistantView } from "./PanelHeader";
import type { AssistantPreviewRequest } from "@config-platform/schema";
import { PreviewStage, seedSymbols } from "./preview/PreviewStage";
import { visualKey } from "../visuals/visuals-api";

export const ASSISTANT_STATUS_KEY = ["assistant-status"];
const VIEW_KEY = "assistant-view";

function storedView(): AssistantView {
  try {
    return localStorage.getItem(VIEW_KEY) === "full" ? "full" : "panel";
  } catch {
    return "panel";
  }
}

export function AssistantButton() {
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AssistantView>(storedView);
  const [openError, setOpenError] = useState<string | null>(null);
  const { data: status } = useQuery({
    queryKey: ASSISTANT_STATUS_KEY,
    queryFn: fetchAssistantStatus,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  // Drawings the assistant wants to see, drawn one at a time out of sight (its unsaved symbols first)
  const [previews, setPreviews] = useState<AssistantPreviewRequest[]>([]);
  const queue = useRef<AssistantPreviewRequest[]>([]);
  const onPreview = useCallback(
    (request: AssistantPreviewRequest) => {
      seedSymbols(queryClient, request);
      queue.current = [...queue.current, request];
      setPreviews(queue.current);
    },
    [queryClient],
  );
  // After changes are applied, every screen reads its data again and shows them
  const onChanged = useCallback(() => void queryClient.invalidateQueries(), [queryClient]);
  const chat = useAssistantChat(pathname, undefined, { onChanged, onPreview });
  const saving = useChatSaving(chat.chatId, chat.turns);
  const { openChat, addPreview } = chat;
  const { opened } = saving;
  const previewDone = useCallback(
    (id: string, picture?: string) => {
      const done = queue.current.find((r) => r.id === id);
      queue.current = queue.current.filter((r) => r.id !== id);
      setPreviews(queue.current);
      // The unsaved symbols were only for this picture
      for (const s of done?.symbols ?? []) queryClient.removeQueries({ queryKey: visualKey(s.ref), exact: true });
      if (picture) addPreview(picture);
    },
    [queryClient, addPreview],
  );

  const openSaved = useCallback(
    async (id: string, quiet = false) => {
      try {
        const saved = await fetchChat(id);
        const turns = fromStorage(saved.turns);
        opened(id, turns);
        openChat(id, turns);
        rememberChat(id);
        setOpenError(null);
      } catch (err) {
        if (quiet) rememberChat(null);
        else setOpenError(err instanceof Error ? `That chat couldn't be opened: ${err.message}` : "That chat couldn't be opened.");
      }
    },
    [opened, openChat],
  );

  // The first time the panel opens, the last chat comes back
  const restored = useRef(false);
  useEffect(() => {
    if (!open || restored.current) return;
    restored.current = true;
    const id = lastChat();
    if (id && !chat.turns.length) void openSaved(id, true);
  }, [open, chat.turns.length, openSaved]);

  const changeView = (next: AssistantView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* the view just isn't remembered */
    }
  };

  if (!status?.available) return null;
  const waiting = chat.turns.some((t) => Object.values(t.proposals).some((p) => p.status === "pending"));
  const activity = !open && (chat.busy || waiting);
  return (
    <>
      <PreviewStage queue={previews} onDone={previewDone} />
      <button
        type="button"
        className={`asst-launch${open ? " is-open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        title={waiting ? "The assistant has changes waiting for you" : "Ask the assistant, or have it build something"}
        aria-label="Assistant"
        aria-expanded={open}
      >
        <Sparkles size={15} />
        <span className="header-label">Assistant</span>
        {activity && <span className={`asst-launch-dot${waiting ? " is-waiting" : ""}`} aria-label={waiting ? "Changes waiting" : "Answering"} />}
      </button>
      {/* On the page itself, not inside the header, so nothing of the app can cover it */}
      {open &&
        createPortal(
          <AssistantPanel
            status={status}
            chat={chat}
            problem={openError ?? saving.problem}
            view={view}
            onView={changeView}
            onClose={() => setOpen(false)}
            onOpenSaved={(id) => void openSaved(id)}
          />,
          document.body,
        )}
    </>
  );
}
