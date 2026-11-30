/** Attaching files to an assistant chat, and showing them again (only to the person who attached them). */
import type { AssistantAttachment } from "@config-platform/schema";
import { API_BASE_URL } from "../config";
import { apiFetch, handleResponse } from "../api/client";

export async function uploadAssistantFile(chatId: string, file: File): Promise<AssistantAttachment> {
  const form = new FormData();
  form.append("chatId", chatId);
  form.append("file", file, file.name);
  return handleResponse<AssistantAttachment>(await apiFetch(`${API_BASE_URL}/assistant/files`, { method: "POST", body: form }));
}

/** Where the browser can show an attached file (images in the chat, others in a new tab) */
export const assistantFileUrl = (id: string) => `${API_BASE_URL}/assistant/files/${encodeURIComponent(id)}`;
