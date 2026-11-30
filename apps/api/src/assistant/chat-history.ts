/**
 * Each person's saved assistant chats in a workspace. Saving a chat keeps the person's latest
 * ASSISTANT_CHAT_LIMITS.recent chats and removes older ones, except pinned chats, which stay
 * (at most ASSISTANT_CHAT_LIMITS.pinned of them). Nobody else can read a person's chats. A chat's
 * attached files go with it.
 */
import { ASSISTANT_CHAT_LIMITS, type AssistantChat, type AssistantChatSaveInput, type AssistantChatSummary } from '@config-platform/schema';
import { pool } from '../db/pool.js';
import { attachmentStore } from './attachment-store.js';

export interface ChatOwner {
  tenantId: string;
  userId: string;
}

const SUMMARY = `id, title, pinned, jsonb_array_length(turns) AS "turnCount", created_at AS "createdAt", updated_at AS "updatedAt"`;

export class ChatHistoryError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export const chatHistory = {
  /** Pinned first, then the most recently used */
  async list(owner: ChatOwner): Promise<AssistantChatSummary[]> {
    const res = await pool.query<AssistantChatSummary>(
      `SELECT ${SUMMARY} FROM public.assistant_chat WHERE tenant_id = $1 AND user_id = $2 ORDER BY pinned DESC, updated_at DESC`,
      [owner.tenantId, owner.userId]
    );
    return res.rows;
  },

  async get(owner: ChatOwner, id: string): Promise<AssistantChat | null> {
    const res = await pool.query<AssistantChat>(
      `SELECT ${SUMMARY}, turns FROM public.assistant_chat WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
      [id, owner.tenantId, owner.userId]
    );
    return res.rows[0] ?? null;
  },

  /** Creates or replaces a chat, then removes the person's oldest unpinned chats beyond the limit */
  async save(owner: ChatOwner, id: string, input: AssistantChatSaveInput): Promise<AssistantChatSummary> {
    const res = await pool.query<AssistantChatSummary>(
      `INSERT INTO public.assistant_chat (id, tenant_id, user_id, title, turns) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, turns = EXCLUDED.turns, updated_at = NOW()
         WHERE assistant_chat.tenant_id = EXCLUDED.tenant_id AND assistant_chat.user_id = EXCLUDED.user_id
       RETURNING ${SUMMARY}`,
      [id, owner.tenantId, owner.userId, input.title, JSON.stringify(input.turns)]
    );
    // The id belongs to someone else's chat
    if (!res.rows[0]) throw new ChatHistoryError('That chat is not yours', 404);
    await pool.query(
      `DELETE FROM public.assistant_chat WHERE tenant_id = $1 AND user_id = $2 AND NOT pinned AND id NOT IN (
         SELECT id FROM public.assistant_chat WHERE tenant_id = $1 AND user_id = $2 AND NOT pinned ORDER BY updated_at DESC LIMIT $3)`,
      [owner.tenantId, owner.userId, ASSISTANT_CHAT_LIMITS.recent]
    );
    await attachmentStore.tidy(owner);
    return res.rows[0];
  },

  async update(owner: ChatOwner, id: string, change: { title?: string; pinned?: boolean }): Promise<AssistantChatSummary> {
    if (change.pinned) {
      const pinned = await pool.query<{ n: number }>(
        `SELECT COUNT(*)::int AS n FROM public.assistant_chat WHERE tenant_id = $1 AND user_id = $2 AND pinned AND id <> $3`,
        [owner.tenantId, owner.userId, id]
      );
      if (pinned.rows[0].n >= ASSISTANT_CHAT_LIMITS.pinned) {
        throw new ChatHistoryError(`You can pin up to ${ASSISTANT_CHAT_LIMITS.pinned} chats. Unpin one first.`, 409);
      }
    }
    // Pinning or renaming doesn't count as using the chat, so its place in the list stays
    const res = await pool.query<AssistantChatSummary>(
      `UPDATE public.assistant_chat SET title = COALESCE($4, title), pinned = COALESCE($5, pinned)
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3 RETURNING ${SUMMARY}`,
      [id, owner.tenantId, owner.userId, change.title ?? null, change.pinned ?? null]
    );
    if (!res.rows[0]) throw new ChatHistoryError('Chat not found', 404);
    return res.rows[0];
  },

  async remove(owner: ChatOwner, id: string): Promise<boolean> {
    const res = await pool.query(`DELETE FROM public.assistant_chat WHERE id = $1 AND tenant_id = $2 AND user_id = $3`, [id, owner.tenantId, owner.userId]);
    if (res.rowCount) await attachmentStore.removeChat(owner, id);
    return Boolean(res.rowCount);
  },
};
