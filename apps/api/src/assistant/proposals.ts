/**
 * Proposals in the database: the assistant's server waits on the row while the person decides,
 * and their "Apply" may reach any app server. The rows stay as a record of what the assistant
 * proposed, who applied it, and what happened.
 */
import type { AssistantChangeResult, AssistantChangeView, AssistantProposalStatus } from '@config-platform/schema';
import { pool } from '../db/pool.js';

export interface NewProposal {
  id: string;
  tenantId: string;
  userId: string;
  title: string;
  changes: AssistantChangeView[];
}

export type DecideResult = 'ok' | 'not-found' | 'already-decided';

export interface ProposalStore {
  create(p: NewProposal): Promise<void>;
  status(id: string): Promise<AssistantProposalStatus | null>;
  /** The person's answer; only theirs, and only while it waits */
  decide(id: string, tenantId: string, userId: string, apply: boolean): Promise<DecideResult>;
  /** Nobody answered (or the chat closed): nothing will be applied. Returns the final status. */
  expire(id: string): Promise<AssistantProposalStatus | null>;
  finish(id: string, status: 'applied' | 'failed', results: AssistantChangeResult[]): Promise<void>;
}

export const proposalStore: ProposalStore = {
  async create(p) {
    await pool.query(
      `INSERT INTO public.assistant_proposal (id, tenant_id, user_id, title, changes) VALUES ($1, $2, $3, $4, $5)`,
      [p.id, p.tenantId, p.userId, p.title, JSON.stringify(p.changes)]
    );
  },

  async status(id) {
    const res = await pool.query<{ status: AssistantProposalStatus }>(`SELECT status FROM public.assistant_proposal WHERE id = $1`, [id]);
    return res.rows[0]?.status ?? null;
  },

  async decide(id, tenantId, userId, apply) {
    const res = await pool.query(
      `UPDATE public.assistant_proposal SET status = $4, decided_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3 AND status = 'pending'`,
      [id, tenantId, userId, apply ? 'approved' : 'declined']
    );
    if (res.rowCount) return 'ok';
    const exists = await pool.query(`SELECT 1 FROM public.assistant_proposal WHERE id = $1 AND tenant_id = $2 AND user_id = $3`, [id, tenantId, userId]);
    return exists.rowCount ? 'already-decided' : 'not-found';
  },

  async expire(id) {
    await pool.query(
      `UPDATE public.assistant_proposal SET status = 'expired', finished_at = NOW() WHERE id = $1 AND status IN ('pending', 'approved')`,
      [id]
    );
    return this.status(id);
  },

  async finish(id, status, results) {
    await pool.query(`UPDATE public.assistant_proposal SET status = $2, results = $3, finished_at = NOW() WHERE id = $1`, [
      id,
      status,
      JSON.stringify(results),
    ]);
  },
};
