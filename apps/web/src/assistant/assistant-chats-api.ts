/**
 * The person's saved assistant chats (kept on the server, per workspace): list, open, save as
 * the conversation goes, pin or rename, delete.
 */
import type { AssistantChat, AssistantChatSaveInput, AssistantChatSummary } from "@config-platform/schema";
import { API_BASE_URL } from "../config";
import { apiFetch, handleResponse } from "../api/client";

export const ASSISTANT_CHATS_KEY = ["assistant-chats"];

const url = (id = "") => `${API_BASE_URL}/assistant/chats${id ? `/${encodeURIComponent(id)}` : ""}`;
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** A new chat's id, made in the browser so a chat can be saved the moment it starts */
export function newChatId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return `ac_${Array.from(bytes, (b) => (b % 36).toString(36)).join("")}`;
}

export async function fetchChats(): Promise<AssistantChatSummary[]> {
  return handleResponse<AssistantChatSummary[]>(await apiFetch(url()));
}

export async function fetchChat(id: string): Promise<AssistantChat> {
  return handleResponse<AssistantChat>(await apiFetch(url(id)));
}

export async function saveChat(id: string, input: AssistantChatSaveInput): Promise<AssistantChatSummary> {
  return handleResponse<AssistantChatSummary>(await apiFetch(url(id), json("PUT", input)));
}

export async function updateChat(id: string, change: { title?: string; pinned?: boolean }): Promise<AssistantChatSummary> {
  return handleResponse<AssistantChatSummary>(await apiFetch(url(id), json("PATCH", change)));
}

export async function deleteChat(id: string): Promise<void> {
  await handleResponse<{ ok: boolean }>(await apiFetch(url(id), { method: "DELETE" }));
}
