/**
 * Talking to the Studio assistant: whether it is available, and asking a question. The answer
 * arrives as a stream of JSON lines (AssistantEvent), so text shows while it is being written.
 */
import type { AssistantChatInput, AssistantEvent, AssistantStatus, AssistantUsageRow } from "@config-platform/schema";
import { API_BASE_URL } from "../config";
import { apiFetch, handleResponse } from "../api/client";

export async function fetchAssistantStatus(): Promise<AssistantStatus> {
  return handleResponse<AssistantStatus>(await apiFetch(`${API_BASE_URL}/assistant/status`));
}

/** Each workspace's assistant use this month (platform admins only) */
export async function fetchAssistantUsage(): Promise<AssistantUsageRow[]> {
  return handleResponse<AssistantUsageRow[]>(await apiFetch(`${API_BASE_URL}/platform/assistant-usage`));
}

/** Applies or declines changes the assistant proposed */
export async function decideProposal(id: string, apply: boolean): Promise<void> {
  await handleResponse<{ ok: boolean }>(
    await apiFetch(`${API_BASE_URL}/assistant/proposals/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apply }),
    }),
  );
}

/** Calls `onLine` for each complete line of a streamed body */
export async function readJsonLines(body: ReadableStream<Uint8Array>, onLine: (value: unknown) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  const flush = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      onLine(JSON.parse(trimmed));
    } catch {
      /* a broken line: skip it */
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffered += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = buffered.indexOf("\n")) >= 0) {
      flush(buffered.slice(0, newline));
      buffered = buffered.slice(newline + 1);
    }
  }
  flush(buffered);
}

/** Asks the assistant; resolves when the answer is complete (or stopped with `signal`) */
export async function askAssistant(
  input: AssistantChatInput,
  onEvent: (event: AssistantEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await apiFetch(`${API_BASE_URL}/assistant/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok || !res.body) {
    let message = "The assistant couldn't answer.";
    try {
      message = (await res.json()).message || message;
    } catch {
      /* not JSON */
    }
    onEvent({ type: "error", message });
    return;
  }
  await readJsonLines(res.body, (value) => onEvent(value as AssistantEvent));
}
