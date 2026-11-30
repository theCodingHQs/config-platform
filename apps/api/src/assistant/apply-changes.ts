/**
 * Runs the changes of an applied proposal one after another, as the person who applied them,
 * through the app's own API. It stops at the first change that fails: later changes usually
 * depend on it, and the person sees exactly what was done.
 */
import type { ErdTable } from '@config-platform/schema';
import { findRoute, type ApiMethod } from './api-catalog.js';
import { resolveValue, type ResolveContext } from './change-placeholders.js';

export interface PlannedChange {
  method: ApiMethod;
  path: string;
  body?: unknown;
  /** The assistant's own words for it */
  summary: string;
}

/** A request to the app's API as the person (`path` starts after /api) */
export type ApiCall = (method: ApiMethod, path: string, body?: unknown) => Promise<{ status: number; body: any }>;

export interface ChangeOutcome {
  action: string;
  ok: boolean;
  /** Why it failed, or "not run" when an earlier change failed */
  message?: string;
  /** The API's reply, for the assistant (ids of what was made) */
  reply?: unknown;
}

/** The API's own words for a refusal */
export function apiError(res: { status: number; body: any }): string {
  const body = res.body;
  const message = typeof body === 'string' ? body : (body?.message ?? body?.error ?? body);
  const text = typeof message === 'string' ? message : JSON.stringify(message);
  return `${res.status === 403 ? 'Not allowed: ' : ''}${(text || `error ${res.status}`).slice(0, 600)}`;
}

export async function applyChanges(changes: PlannedChange[], call: ApiCall): Promise<ChangeOutcome[]> {
  let entities: Promise<ErdTable[]> | null = null;
  const ctx: ResolveContext = {
    replies: [],
    entities: () =>
      (entities ??= call('GET', '/schema/entities').then((res) => {
        if (res.status !== 200) throw new Error(`couldn't read the entities (${apiError(res)})`);
        return res.body as ErdTable[];
      })),
  };
  const outcomes: ChangeOutcome[] = [];

  for (const change of changes) {
    const action = findRoute(change.method, change.path)?.does ?? `${change.method} ${change.path}`;
    if (outcomes.some((o) => !o.ok)) {
      outcomes.push({ action, ok: false, message: 'not run, because an earlier change failed' });
      continue;
    }
    try {
      const path = String(await resolveValue(change.path, ctx, true));
      // The path is checked again with its ids filled in
      if (!findRoute(change.method, path)) throw new Error(`${change.method} ${path} isn't something the assistant may do`);
      const body = change.body === undefined ? undefined : await resolveValue(change.body, ctx);
      const res = await call(change.method, path, body);
      if (res.status < 200 || res.status >= 300) {
        outcomes.push({ action, ok: false, message: apiError(res) });
        continue;
      }
      ctx.replies.push(res.body);
      entities = null; // the change may have changed them
      outcomes.push({ action, ok: true, reply: res.body });
    } catch (err) {
      outcomes.push({ action, ok: false, message: err instanceof Error ? err.message : String(err) });
    }
  }
  return outcomes;
}
