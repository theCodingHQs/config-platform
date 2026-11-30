/**
 * What the assistant cost each workspace per calendar month (UTC, like Anthropic's billing), so a
 * monthly budget can be kept and platform admins see where the money goes.
 */
import type { AssistantUsageRow } from '@config-platform/schema';
import { pool } from '../db/pool.js';

export const usageMonth = (now = new Date()) => now.toISOString().slice(0, 7);

/** Estimated spend of one workspace this month (US dollars) */
export async function monthCostUsd(tenantId: string, month = usageMonth()): Promise<number> {
  const res = await pool.query<{ cost: string }>('SELECT cost_usd AS cost FROM public.assistant_usage WHERE tenant_id = $1 AND month = $2', [tenantId, month]);
  return Number(res.rows[0]?.cost ?? 0);
}

export async function recordUsage(
  tenantId: string,
  used: { questions: number; inputTokens: number; outputTokens: number; costUsd: number },
  month = usageMonth()
): Promise<void> {
  await pool.query(
    `INSERT INTO public.assistant_usage (tenant_id, month, questions, input_tokens, output_tokens, cost_usd)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (tenant_id, month) DO UPDATE SET
       questions = assistant_usage.questions + EXCLUDED.questions,
       input_tokens = assistant_usage.input_tokens + EXCLUDED.input_tokens,
       output_tokens = assistant_usage.output_tokens + EXCLUDED.output_tokens,
       cost_usd = assistant_usage.cost_usd + EXCLUDED.cost_usd,
       updated_at = NOW()`,
    [tenantId, month, used.questions, used.inputTokens, used.outputTokens, used.costUsd]
  );
}

/** Every workspace's use this month, the most expensive first */
export async function monthUsage(month = usageMonth()): Promise<AssistantUsageRow[]> {
  const res = await pool.query<{ tenant_id: string; name: string | null; questions: number; cost: string }>(
    `SELECT u.tenant_id, t.name, u.questions, u.cost_usd AS cost
       FROM public.assistant_usage u LEFT JOIN public.tenant t ON t.id = u.tenant_id
      WHERE u.month = $1 ORDER BY u.cost_usd DESC, t.name`,
    [month]
  );
  return res.rows.map((r) => ({ tenantId: r.tenant_id, workspace: r.name ?? r.tenant_id, questions: r.questions, costUsd: Number(r.cost) }));
}
