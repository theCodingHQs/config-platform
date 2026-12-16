/**
 * Drawing previews in the database: the assistant's server waits on the row while the person's
 * browser draws the visual, and the picture may arrive at any app server. A row is removed once
 * the assistant has its picture; rows nobody answered are cleared after an hour.
 */
import { pool } from '../db/pool.js';

export type PreviewResult = { status: 'pending' } | { status: 'done'; image: Buffer; note?: string } | { status: 'failed'; error: string };

export type FinishResult = 'ok' | 'not-found' | 'already-finished';

export interface PreviewStore {
  create(id: string, tenantId: string, userId: string): Promise<void>;
  /** The picture (or why there is none), or null when the row is gone */
  result(id: string): Promise<PreviewResult | null>;
  /** The browser's answer; only the person who asked, and only once */
  finish(id: string, tenantId: string, userId: string, answer: { image: Buffer; note?: string } | { error: string }): Promise<FinishResult>;
  remove(id: string): Promise<void>;
}

export const previewStore: PreviewStore = {
  async create(id, tenantId, userId) {
    await pool.query(`DELETE FROM public.assistant_preview WHERE created_at < NOW() - INTERVAL '1 hour'`);
    await pool.query(`INSERT INTO public.assistant_preview (id, tenant_id, user_id) VALUES ($1, $2, $3)`, [id, tenantId, userId]);
  },

  async result(id) {
    const res = await pool.query<{ status: string; image: Buffer | null; note: string | null; error: string | null }>(
      `SELECT status, image, note, error FROM public.assistant_preview WHERE id = $1`,
      [id]
    );
    const row = res.rows[0];
    if (!row) return null;
    if (row.status === 'done' && row.image) return { status: 'done', image: row.image, ...(row.note ? { note: row.note } : {}) };
    if (row.status === 'failed') return { status: 'failed', error: row.error ?? 'The picture could not be made' };
    return { status: 'pending' };
  },

  async finish(id, tenantId, userId, answer) {
    const done = 'image' in answer;
    const res = await pool.query(
      `UPDATE public.assistant_preview SET status = $4, image = $5, note = $6, error = $7
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3 AND status = 'pending'`,
      [id, tenantId, userId, done ? 'done' : 'failed', done ? answer.image : null, done ? (answer.note ?? null) : null, done ? null : answer.error]
    );
    if (res.rowCount) return 'ok';
    const exists = await pool.query(`SELECT 1 FROM public.assistant_preview WHERE id = $1 AND tenant_id = $2 AND user_id = $3`, [id, tenantId, userId]);
    return exists.rowCount ? 'already-finished' : 'not-found';
  },

  async remove(id) {
    await pool.query(`DELETE FROM public.assistant_preview WHERE id = $1`, [id]);
  },
};
