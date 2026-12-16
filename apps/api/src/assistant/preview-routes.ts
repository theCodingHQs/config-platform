/**
 * POST /assistant/previews/:id  the person's browser sends the picture of a drawing the assistant
 *                               asked to see (PNG as base64), or why it couldn't draw it
 *
 * Only the person whose question asked for it, and only once.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { AssistantPreviewIdSchema, AssistantPreviewInputSchema } from '@config-platform/schema';
import { csrfCheckHook } from '../auth/session-middleware.js';
import { hasMinRole } from '../auth/auth-types.js';
import { previewStore, type PreviewStore } from './preview-store.js';

/** Largest picture accepted (a full-size drawing as PNG is usually well under 1 MB) */
export const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ERROR_NAMES: Record<number, string> = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict' };
const refuse = (reply: FastifyReply, status: number, message: string) =>
  reply.status(status).send({ statusCode: status, error: ERROR_NAMES[status] ?? 'Error', message });

/** The PNG in a base64 string (a data: URL prefix is fine), or null when it isn't one */
export function pngFrom(base64: string): Buffer | null {
  const image = Buffer.from(base64.replace(/^data:image\/png;base64,/, ''), 'base64');
  if (image.length > MAX_PREVIEW_BYTES || !PNG.every((b, i) => image[i] === b)) return null;
  return image;
}

export async function previewRoutes(fastify: FastifyInstance, store: PreviewStore = previewStore) {
  fastify.post('/assistant/previews/:id', { preHandler: csrfCheckHook, bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const { tenantId, userId, role } = req.session;
    if (!hasMinRole(role, 'builder')) return refuse(reply, 403, 'The assistant is for Studio users (builder role or higher)');
    const id = AssistantPreviewIdSchema.safeParse((req.params as { id: string }).id);
    const body = AssistantPreviewInputSchema.safeParse(req.body);
    if (!id.success || !body.success) return refuse(reply, 400, 'Send the picture (image) or why there is none (error)');

    let answer: { image: Buffer; note?: string } | { error: string };
    if ('image' in body.data) {
      const image = pngFrom(body.data.image);
      if (!image) return refuse(reply, 400, 'The picture must be a PNG of at most 5 MB');
      answer = { image, ...(body.data.note ? { note: body.data.note } : {}) };
    } else {
      answer = { error: body.data.error };
    }
    const result = await store.finish(id.data, tenantId, userId, answer);
    if (result === 'not-found') return refuse(reply, 404, 'No drawing is waiting for this picture');
    if (result === 'already-finished') return refuse(reply, 409, 'This picture was already sent');
    return { ok: true };
  });
}
