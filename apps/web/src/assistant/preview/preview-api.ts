/** Sending the picture of a drawing the assistant asked to see (or why there is none) */
import type { AssistantPreviewInput } from "@config-platform/schema";
import { API_BASE_URL } from "../../config";
import { apiFetch, handleResponse } from "../../api/client";

export async function sendPreview(id: string, answer: AssistantPreviewInput): Promise<void> {
  await handleResponse<{ ok: boolean }>(
    await apiFetch(`${API_BASE_URL}/assistant/previews/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(answer),
    }),
  );
}
