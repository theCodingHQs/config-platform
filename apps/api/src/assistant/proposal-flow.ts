/**
 * A proposal from start to end: show the changes to the person, wait for their answer, apply them
 * if they say so, and tell the assistant what happened (so it can explain, or fix a failure).
 */
import crypto from 'node:crypto';
import type { AssistantChangeView, AssistantEvent } from '@config-platform/schema';
import { findRoute, isDanger } from './api-catalog.js';
import { applyChanges, type ApiCall, type ChangeOutcome, type PlannedChange } from './apply-changes.js';
import type { ProposalStore } from './proposals.js';
import { withoutSecrets } from './secrets.js';

export interface ProposalDeps {
  store: ProposalStore;
  tenantId: string;
  userId: string;
  emit(event: AssistantEvent): void;
  call: ApiCall;
  signal: AbortSignal;
  /** How long the person has to answer (default 15 minutes) */
  waitMs?: number;
  /** How often the answer is looked for (default 1 second) */
  pollMs?: number;
}

export type Propose = (title: string, changes: PlannedChange[]) => Promise<string>;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

/** The keys worth keeping from a reply (ids of what was made), before the rest */
const FIRST_KEYS = ['id', 'entityId', 'name', 'label', 'route', 'version', 'kind', 'status', 'success'];

export function replyGist(raw: unknown, maxChars = 1200): string {
  const reply = withoutSecrets(raw);
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return JSON.stringify(reply ?? null).slice(0, maxChars);
  const r = reply as Record<string, unknown>;
  const ordered = Object.fromEntries([
    ...FIRST_KEYS.filter((k) => k in r).map((k) => [k, r[k]]),
    ...Object.entries(r).filter(([k]) => !FIRST_KEYS.includes(k) && k !== 'ddl'),
  ]);
  const json = JSON.stringify(ordered);
  return json.length > maxChars ? `${json.slice(0, maxChars)}…` : json;
}

function outcomeText(outcomes: ChangeOutcome[]): string {
  return outcomes
    .map((o, i) => `${i + 1}. ${o.action}: ${o.ok ? `done. Reply: ${replyGist(o.reply)}` : `FAILED: ${o.message}`}`)
    .join('\n');
}

export function proposer(deps: ProposalDeps): Propose {
  const { store, emit, signal } = deps;
  const waitMs = deps.waitMs ?? 15 * 60_000;
  const pollMs = deps.pollMs ?? 1000;

  /** The person's answer: approved, declined, or expired when they didn't answer in time */
  async function decision(id: string) {
    const until = Date.now() + waitMs;
    while (!signal.aborted && Date.now() < until) {
      const status = await store.status(id);
      if (status && status !== 'pending') return status;
      await sleep(pollMs, signal);
    }
    return store.expire(id);
  }

  return async (title, changes) => {
    const id = `ap_${crypto.randomBytes(8).toString('hex')}`;
    const views: AssistantChangeView[] = changes.map((c) => {
      const route = findRoute(c.method, c.path);
      return {
        action: route?.does ?? `${c.method} ${c.path}`,
        summary: c.summary,
        danger: route ? isDanger(route) : true,
        method: c.method as AssistantChangeView['method'],
        path: c.path,
        ...(c.body === undefined ? {} : { body: c.body }),
      };
    });
    await store.create({ id, tenantId: deps.tenantId, userId: deps.userId, title, changes: views });
    emit({ type: 'proposal', proposal: { id, title, changes: views } });

    const status = await decision(id);
    if (signal.aborted) return 'The chat was closed before the person answered; nothing was changed.';
    if (status === 'declined') {
      emit({ type: 'proposal-result', id, status: 'declined' });
      return 'The person chose not to apply these changes; nothing was changed. Ask what they would like instead, if it is not clear.';
    }
    if (status !== 'approved') {
      emit({ type: 'proposal-result', id, status: 'expired' });
      return "The person didn't answer, so nothing was changed.";
    }

    const outcomes = await applyChanges(changes, deps.call);
    const results = outcomes.map(({ action, ok, message }) => ({ action, ok, ...(message ? { message } : {}) }));
    const final = outcomes.every((o) => o.ok) ? 'applied' : 'failed';
    await store.finish(id, final, results);
    emit({ type: 'proposal-result', id, status: final, results });
    return `${final === 'applied' ? 'The person applied the changes; all of them worked.' : 'The person applied the changes, but one failed; the ones after it did not run.'}\n${outcomeText(outcomes)}`;
  };
}
