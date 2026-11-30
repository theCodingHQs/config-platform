/**
 * Attached files in the database, kept with the chat they were attached in. Only the person who
 * attached a file can read it. Files go when their chat goes (deleted, or making room for newer
 * chats); files of a chat that was never saved go after a day.
 */
import crypto from 'node:crypto';
import { ASSISTANT_FILE_LIMITS, type AssistantAttachment, type AssistantAttachmentKind } from '@config-platform/schema';
import { pool } from '../db/pool.js';
import type { ChatOwner } from './chat-history.js';
import { AttachmentError, type ReadAttachment } from './attachments.js';

export interface StoredFile extends AssistantAttachment {
  mediaType: string;
  data: Buffer | null;
  text: string | null;
}

const newFileId = () => `af_${crypto.randomBytes(9).toString('hex').slice(0, 16)}`;

export const attachmentStore = {
  async save(owner: ChatOwner, chatId: string, name: string, size: number, read: ReadAttachment): Promise<AssistantAttachment> {
    const used = await pool.query<{ total: string }>(`SELECT COALESCE(SUM(size), 0) AS total FROM public.assistant_file WHERE tenant_id = $1 AND user_id = $2`, [
      owner.tenantId,
      owner.userId,
    ]);
    if (Number(used.rows[0].total) + size > ASSISTANT_FILE_LIMITS.totalBytes) {
      throw new AttachmentError('Your attached files are using all their space. Delete some older chats with files to make room.');
    }
    const id = newFileId();
    await pool.query(
      `INSERT INTO public.assistant_file (id, tenant_id, user_id, chat_id, name, kind, media_type, size, data, text, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, owner.tenantId, owner.userId, chatId, name, read.kind, read.mediaType, size, read.data ?? null, read.text ?? null, read.note ?? null]
    );
    return { id, name, kind: read.kind, size, ...(read.note ? { note: read.note } : {}) };
  },

  /** The person's files among `ids`, in the order asked (missing ones left out) */
  async load(owner: ChatOwner, ids: string[]): Promise<StoredFile[]> {
    if (!ids.length) return [];
    const res = await pool.query<{ id: string; name: string; kind: AssistantAttachmentKind; media_type: string; size: number; data: Buffer | null; text: string | null; note: string | null }>(
      `SELECT id, name, kind, media_type, size, data, text, note FROM public.assistant_file WHERE tenant_id = $1 AND user_id = $2 AND id = ANY($3)`,
      [owner.tenantId, owner.userId, ids]
    );
    const byId = new Map(res.rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => {
      const r = byId.get(id);
      return r ? [{ id: r.id, name: r.name, kind: r.kind, size: r.size, mediaType: r.media_type, data: r.data, text: r.text, ...(r.note ? { note: r.note } : {}) }] : [];
    });
  },

  /** Files whose chat is gone (and day-old files of chats never saved) */
  async tidy(owner: ChatOwner): Promise<void> {
    await pool.query(
      `DELETE FROM public.assistant_file f WHERE f.tenant_id = $1 AND f.user_id = $2
         AND NOT EXISTS (SELECT 1 FROM public.assistant_chat c WHERE c.id = f.chat_id AND c.tenant_id = f.tenant_id AND c.user_id = f.user_id)
         AND f.created_at < NOW() - INTERVAL '1 day'`,
      [owner.tenantId, owner.userId]
    );
  },

  async removeChat(owner: ChatOwner, chatId: string): Promise<void> {
    await pool.query(`DELETE FROM public.assistant_file WHERE tenant_id = $1 AND user_id = $2 AND chat_id = $3`, [owner.tenantId, owner.userId, chatId]);
  },
};
