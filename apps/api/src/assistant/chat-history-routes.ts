/**
 * GET    /assistant/chats       the person's saved chats in this workspace (pinned first)
 * GET    /assistant/chats/:id   one chat with everything in it
 * PUT    /assistant/chats/:id   save a chat (the panel saves as the conversation goes)
 * PATCH  /assistant/chats/:id   pin, unpin or rename
 * DELETE /assistant/chats/:id
 *
 * Only for people who may use the assistant (builder and up), and only their own chats.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AssistantChatIdSchema, AssistantChatSaveInputSchema, AssistantChatUpdateInputSchema } from '@config-platform/schema';
import { csrfCheckHook } from '../auth/session-middleware.js';
import { hasMinRole } from '../auth/auth-types.js';
import { chatHistory, ChatHistoryError, type ChatOwner } from './chat-history.js';

/** A chat with proposals can hold whole page drafts; keep a generous but bounded size */
const CHAT_BODY_LIMIT = 3 * 1024 * 1024;

const ERROR_NAMES: Record<number, string> = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict' };
const fail = (reply: FastifyReply, status: number, message: string) =>
  reply.status(status).send({ statusCode: status, error: ERROR_NAMES[status] ?? 'Error', message });

/** The owner of the request, or null after refusing it */
function ownerOf(req: FastifyRequest, reply: FastifyReply): ChatOwner | null {
  if (!hasMinRole(req.session.role, 'builder')) {
    fail(reply, 403, 'The assistant is for Studio users (builder role or higher)');
    return null;
  }
  return { tenantId: req.session.tenantId, userId: req.session.userId };
}

function chatId(req: FastifyRequest, reply: FastifyReply): string | null {
  const parsed = AssistantChatIdSchema.safeParse((req.params as { id?: string }).id);
  if (parsed.success) return parsed.data;
  fail(reply, 400, 'Not a chat id');
  return null;
}

async function answer<T>(reply: FastifyReply, work: () => Promise<T>) {
  try {
    return await work();
  } catch (err) {
    if (err instanceof ChatHistoryError) return fail(reply, err.status, err.message);
    throw err;
  }
}

export async function chatHistoryRoutes(fastify: FastifyInstance) {
  fastify.get('/assistant/chats', async (req, reply) => {
    const owner = ownerOf(req, reply);
    return owner ? await chatHistory.list(owner) : reply;
  });

  fastify.get('/assistant/chats/:id', async (req, reply) => {
    const owner = ownerOf(req, reply);
    const id = owner && chatId(req, reply);
    if (!owner || !id) return reply;
    return (await chatHistory.get(owner, id)) ?? fail(reply, 404, 'Chat not found');
  });

  fastify.put('/assistant/chats/:id', { preHandler: csrfCheckHook, bodyLimit: CHAT_BODY_LIMIT }, async (req, reply) => {
    const owner = ownerOf(req, reply);
    const id = owner && chatId(req, reply);
    if (!owner || !id) return reply;
    const parsed = AssistantChatSaveInputSchema.safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, parsed.error.issues[0]?.message ?? 'Not a chat');
    return answer(reply, () => chatHistory.save(owner, id, parsed.data));
  });

  fastify.patch('/assistant/chats/:id', { preHandler: csrfCheckHook }, async (req, reply) => {
    const owner = ownerOf(req, reply);
    const id = owner && chatId(req, reply);
    if (!owner || !id) return reply;
    const parsed = AssistantChatUpdateInputSchema.safeParse(req.body);
    if (!parsed.success) return fail(reply, 400, parsed.error.issues[0]?.message ?? 'Say what to change');
    return answer(reply, () => chatHistory.update(owner, id, parsed.data));
  });

  fastify.delete('/assistant/chats/:id', { preHandler: csrfCheckHook }, async (req, reply) => {
    const owner = ownerOf(req, reply);
    const id = owner && chatId(req, reply);
    if (!owner || !id) return reply;
    return (await chatHistory.remove(owner, id)) ? { ok: true } : fail(reply, 404, 'Chat not found');
  });
}
