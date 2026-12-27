/**
 * GET  /assistant/status                  whether this person can use the assistant, and whether Claude answers
 * POST /assistant/chat                    ask a question; the answer streams back as JSON lines (AssistantEvent)
 * POST /assistant/proposals/:id/decision  apply or decline changes the assistant proposed
 *
 * The assistant reaches the app only through the app's own API, signed in as the person asking,
 * so it can never see or do more than they can. It changes nothing until the person applies the
 * changes it proposes. Studio users (builder and up) may use it. Questions are refused when the
 * workspace has used its monthly budget, while the person's previous question is still running,
 * or after too many questions in an hour; one question may spend at most MAX_QUESTION_COST_USD.
 */
import { waitUntil } from '@vercel/functions';
import { isServerless } from '../serverless.js';
import { PassThrough } from 'node:stream';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AssistantChatInputSchema, AssistantDecisionInputSchema, todayPlainDate, type AssistantEvent, type AssistantStatus } from '@config-platform/schema';
import { csrfCheckHook } from '../auth/session-middleware.js';
import { SESSION_COOKIE } from '../auth/auth-service.js';
import { hasMinRole } from '../auth/auth-types.js';
import { brainFor, readAssistantConfig, type AssistantConfig } from './assistant-config.js';
import { ASSISTANT_TOOLS, toolContext, type ApiGet } from './assistant-tools.js';
import { CHANGE_TOOLS } from './change-tools.js';
import { runAssistant } from './assistant-loop.js';
import { ASSISTANT_RULES, situation } from './system-prompt.js';
import { describeScreen } from './screen-context.js';
import { manualFor } from './manual-lookup.js';
import { assistantLimits } from './assistant-limits.js';
import { monthCostUsd, recordUsage } from './assistant-usage.js';
import { proposer } from './proposal-flow.js';
import { proposalStore } from './proposals.js';
import type { ApiCall } from './apply-changes.js';
import { chatHistoryRoutes } from './chat-history-routes.js';
import { attachmentRoutes } from './attachment-routes.js';
import { withAttachments } from './question-attachments.js';
import { previewer } from './preview-flow.js';
import { previewStore } from './preview-store.js';
import { previewRoutes } from './preview-routes.js';
import { PREVIEW_TOOL } from './preview-tool.js';

const NO_KEY = 'No Claude API key is set. A platform admin can add it under Studio → Platform → Studio assistant.';
/** Most one question may spend (US dollars), so a long building task can't run away with the budget */
export const MAX_QUESTION_COST_USD = 1;
/** Rounds of actions in one question: building something takes several look-ups and a proposal */
const MAX_ROUNDS = 25;
/** How often a keep-alive line is sent while the assistant works or waits for the person */
const PING_MS = 20_000;

/** Requests to this app's API as the signed-in person of `req` (same session, same CSRF token) */
function apiAs(fastify: FastifyInstance, req: FastifyRequest): { get: ApiGet; call: ApiCall } {
  const cookies = (req.cookies as Record<string, string> | undefined) ?? {};
  const sid = cookies[SESSION_COOKIE] ?? '';
  const csrf = cookies.csrf_token ?? '';
  const call: ApiCall = async (method, path, body) => {
    const [url, search] = path.split('?');
    const res = await fastify.inject({
      method,
      url: `/api${url}${search ? `?${search}` : ''}`,
      cookies: { [SESSION_COOKIE]: sid, csrf_token: csrf },
      headers: { 'x-csrf-token': csrf },
      ...(body === undefined ? {} : { payload: body as any }),
    });
    let parsed: unknown = res.body;
    try {
      parsed = res.json();
    } catch {
      /* plain text */
    }
    return { status: res.statusCode, body: parsed };
  };
  const get: ApiGet = async (path, query) => {
    const search = query && Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
    return call('GET', `${path}${search}`);
  };
  return { get, call };
}

/** "$25.00" */
const dollars = (n: number) => `$${n.toFixed(2)}`;
const OUT_OF_BUDGET = (limit: number) =>
  `This workspace has used its assistant budget for this month (${dollars(limit)}). A platform admin can raise it under Studio → Platform → Studio assistant.`;

/** Why the workspace can't ask right now (with the HTTP status), or null when it can */
async function blocker(tenantId: string, config: AssistantConfig): Promise<{ status: number; message: string } | null> {
  if (config.brain !== 'claude') return { status: 409, message: 'The assistant is switched off on this server' };
  if (!config.apiKey) return { status: 409, message: NO_KEY };
  if (config.monthlyLimitUsd > 0 && (await monthCostUsd(tenantId)) >= config.monthlyLimitUsd) {
    return { status: 429, message: OUT_OF_BUDGET(config.monthlyLimitUsd) };
  }
  return null;
}

const ERROR_NAMES: Record<number, string> = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 429: 'Too Many Requests' };
const refuse = (status: number, message: string) => ({ statusCode: status, error: ERROR_NAMES[status] ?? 'Error', message });

export async function assistantRoutes(fastify: FastifyInstance) {
  await chatHistoryRoutes(fastify);
  await attachmentRoutes(fastify);
  await previewRoutes(fastify);

  fastify.get('/assistant/status', async (req): Promise<AssistantStatus> => {
    const config = readAssistantConfig();
    if (config.brain !== 'claude' || !hasMinRole(req.session.role, 'builder')) return { available: false, brain: config.brain };
    const brain = brainFor(config);
    if (!brain) return { available: true, brain: config.brain, problem: NO_KEY };
    const problem = await brain.problem();
    return { available: true, brain: config.brain, model: brain.model, ...(problem ? { problem } : {}) };
  });

  fastify.post('/assistant/proposals/:id/decision', { preHandler: csrfCheckHook }, async (req, reply) => {
    const { tenantId, userId, role } = req.session;
    if (!hasMinRole(role, 'builder')) return reply.status(403).send(refuse(403, 'The assistant is for Studio users (builder role or higher)'));
    const parsed = AssistantDecisionInputSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send(refuse(400, 'Say whether to apply the changes'));
    const { id } = req.params as { id: string };
    const result = await proposalStore.decide(id, tenantId, userId, parsed.data.apply);
    if (result === 'not-found') return reply.status(404).send(refuse(404, 'These changes are not waiting for you'));
    if (result === 'already-decided') return reply.status(409).send(refuse(409, 'These changes were already answered, or waited too long'));
    return { ok: true };
  });

  fastify.post('/assistant/chat', { preHandler: csrfCheckHook }, async (req, reply) => {
    const { tenantId, userId, role } = req.session;
    if (!hasMinRole(role, 'builder')) return reply.status(403).send(refuse(403, 'The assistant is for Studio users (builder role or higher)'));
    const config = readAssistantConfig();
    const blocked = await blocker(tenantId, config);
    if (blocked) return reply.status(blocked.status).send(refuse(blocked.status, blocked.message));
    const brain = brainFor(config);
    if (!brain) return reply.status(409).send(refuse(409, NO_KEY));
    const parsed = AssistantChatInputSchema.safeParse(req.body);
    if (!parsed.success || parsed.data.messages[parsed.data.messages.length - 1].role !== 'user') {
      return reply.status(400).send(refuse(400, 'Send the conversation, ending with the new question'));
    }
    const turn = assistantLimits.start(userId);
    if (!turn.ok) return reply.status(429).send(refuse(429, turn.message));

    const { get, call } = apiAs(fastify, req);
    const [dates, spentBefore, messages] = await Promise.all([
      get('/workspace/date-settings'),
      monthCostUsd(tenantId),
      withAttachments({ tenantId, userId }, parsed.data.messages),
    ]);
    const today = todayPlainDate(dates.status === 200 ? dates.body?.timeZone : undefined);
    const question = parsed.data.messages[parsed.data.messages.length - 1].content;

    const stream = new PassThrough();
    const stop = new AbortController();
    // The person closed the panel or asked something else: stop the brain too
    reply.raw.on('close', () => {
      if (!reply.raw.writableFinished) stop.abort();
    });
    const emit = (event: AssistantEvent) => {
      if (!stream.writableEnded) stream.write(`${JSON.stringify(event)}\n`);
    };
    const ping = setInterval(() => emit({ type: 'ping' }), PING_MS);
    const used = { questions: 1, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    const propose = proposer({
      store: proposalStore,
      tenantId,
      userId,
      emit,
      call,
      signal: stop.signal,
      // A Vercel function ends after 5 minutes: stop waiting while there's time left to say so
      ...(isServerless() ? { waitMs: 3 * 60_000 } : {}),
    });
    // The assistant's eyes: the person's browser draws a visual and sends the picture back
    const preview = previewer({ store: previewStore, tenantId, userId, emit, signal: stop.signal });

    const run = runAssistant({
      brain,
      tools: [...ASSISTANT_TOOLS, ...CHANGE_TOOLS, PREVIEW_TOOL],
      ctx: toolContext(get, propose, preview),
      system: ASSISTANT_RULES,
      situation: [situation({ workspace: req.session.tenantName, role, today, screen: describeScreen(parsed.data.screen) }), manualFor(question)]
        .filter(Boolean)
        .join('\n\n'),
      messages,
      emit,
      onUsage: (u) => {
        used.inputTokens += u.inputTokens;
        used.outputTokens += u.outputTokens;
        used.costUsd += u.costUsd;
      },
      mayContinue: async () => {
        if (used.costUsd >= MAX_QUESTION_COST_USD) {
          return `This question has used its limit of ${dollars(MAX_QUESTION_COST_USD)}, so the assistant stopped. Changes already applied stay. Ask again to carry on with the rest.`;
        }
        if (config.monthlyLimitUsd > 0 && spentBefore + used.costUsd >= config.monthlyLimitUsd) return OUT_OF_BUDGET(config.monthlyLimitUsd);
        return null;
      },
      maxRounds: MAX_ROUNDS,
      signal: stop.signal,
    })
      .catch((err) => req.log.error({ err }, 'assistant failed'))
      .finally(() => {
        clearInterval(ping);
        turn.done();
        stream.end();
        // Every question counts toward the workspace's budget, also one that stopped half-way
        return recordUsage(tenantId, used).catch((err) => req.log.error({ err }, 'could not record assistant usage'));
      });
    // On Vercel, keeps the function going until the usage is saved (elsewhere this does nothing)
    waitUntil(run);

    return reply
      .header('Content-Type', 'application/x-ndjson; charset=utf-8')
      .header('Cache-Control', 'no-cache, no-transform')
      .header('X-Accel-Buffering', 'no')
      .send(stream);
  });
}
