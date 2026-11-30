/**
 * The person's saved chats for the history list: pinned first, then the latest. Pinning and
 * deleting show at once and go back if the server says no.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AssistantChatSummary } from "@config-platform/schema";
import { ASSISTANT_CHATS_KEY, deleteChat, fetchChats, updateChat } from "./assistant-chats-api";

/** The list as it was before a change shown in advance */
interface Undo {
  before?: AssistantChatSummary[];
}

export function useChatHistory(enabled: boolean) {
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const list = useQuery({ queryKey: ASSISTANT_CHATS_KEY, queryFn: fetchChats, enabled, staleTime: 15_000 });

  /** Changes the list at once; puts it back if the server refuses */
  const optimistic = async (change: (chats: AssistantChatSummary[]) => AssistantChatSummary[]): Promise<Undo> => {
    await queryClient.cancelQueries({ queryKey: ASSISTANT_CHATS_KEY });
    const before = queryClient.getQueryData<AssistantChatSummary[]>(ASSISTANT_CHATS_KEY);
    if (before) queryClient.setQueryData(ASSISTANT_CHATS_KEY, change(before));
    return { before };
  };
  const failed = (err: unknown, _vars: unknown, undo?: Undo) => {
    if (undo?.before) queryClient.setQueryData(ASSISTANT_CHATS_KEY, undo.before);
    setProblem(err instanceof Error ? err.message : "That didn't work.");
  };
  const settled = () => void queryClient.invalidateQueries({ queryKey: ASSISTANT_CHATS_KEY });

  const pin = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) => updateChat(id, { pinned }),
    onMutate: ({ id, pinned }) => {
      setProblem(null);
      return optimistic((chats) => chats.map((c) => (c.id === id ? { ...c, pinned } : c)));
    },
    onError: failed,
    onSettled: settled,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteChat(id),
    onMutate: (id) => {
      setProblem(null);
      return optimistic((chats) => chats.filter((c) => c.id !== id));
    },
    onError: failed,
    onSettled: settled,
  });

  return {
    chats: list.data ?? [],
    loading: list.isLoading,
    loadError: list.error instanceof Error ? list.error.message : null,
    problem,
    pin: (id: string, pinned: boolean) => pin.mutate({ id, pinned }),
    remove: (id: string) => remove.mutate(id),
  };
}
