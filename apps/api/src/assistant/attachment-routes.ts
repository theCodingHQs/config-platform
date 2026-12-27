/**
 * POST /assistant/files      attach a file to a chat (multipart: the file, and chatId)
 * GET  /assistant/files/:id  the file again, for its preview in the chat (only for who attached it)
 *
 * For people who may use the assistant (builder and up).
 */
import { uploadLimitMb } from '../serverless.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AssistantChatIdSchema, AssistantFileIdSchema } from '@config-platform/schema';
import { csrfCheckHook } from '../auth/session-middleware.js';
import { hasMinRole } from '../auth/auth-types.js';
import { readAttachment, AttachmentError } from './attachments.js';
import { attachmentStore } from './attachment-store.js';

const ERROR_NAMES: Record<number, string> = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 413: 'Payload Too Large' };
const refuse = (reply: FastifyReply, status: number, message: string) =>
  reply.status(status).send({ statusCode: status, error: ERROR_NAMES[status] ?? 'Error', message });

async function readUpload(req: FastifyRequest): Promise<{ buffer: Buffer; name: string; chatId: string } | null> {
  let buffer: Buffer | null = null;
  let name = '';
  let chatId = '';
  for await (const part of req.parts()) {
    if (part.type === 'file') {
      name = part.filename || 'file';
      buffer = await part.toBuffer();
    } else if (part.fieldname === 'chatId') {
      chatId = String(part.value ?? '');
    }
  }
  return buffer ? { buffer, name, chatId } : null;
}

export async function attachmentRoutes(fastify: FastifyInstance) {
  fastify.post('/assistant/files', { preHandler: csrfCheckHook }, async (req, reply) => {
    if (!hasMinRole(req.session.role, 'builder')) return refuse(reply, 403, 'The assistant is for Studio users (builder role or higher)');
    let upload: Awaited<ReturnType<typeof readUpload>>;
    try {
      upload = await readUpload(req);
    } catch (err: any) {
      // The upload limit was passed, or the request wasn't a file upload
      const tooBig = err?.code === 'FST_REQ_FILE_TOO_LARGE' || err?.statusCode === 413;
      return refuse(reply, tooBig ? 413 : 400, tooBig ? `Files can be up to ${uploadLimitMb()} MB` : 'Send a file');
    }
    if (!upload) return refuse(reply, 400, 'Send a file');
    if (!AssistantChatIdSchema.safeParse(upload.chatId).success) return refuse(reply, 400, 'Say which chat the file is for');
    const owner = { tenantId: req.session.tenantId, userId: req.session.userId };
    try {
      const read = await readAttachment(upload.buffer, upload.name);
      await attachmentStore.tidy(owner);
      return await attachmentStore.save(owner, upload.chatId, upload.name.slice(0, 200), upload.buffer.length, read);
    } catch (err) {
      if (err instanceof AttachmentError) return refuse(reply, 400, err.message);
      throw err;
    }
  });

  fastify.get('/assistant/files/:id', async (req, reply) => {
    if (!hasMinRole(req.session.role, 'builder')) return refuse(reply, 403, 'The assistant is for Studio users (builder role or higher)');
    const id = AssistantFileIdSchema.safeParse((req.params as { id?: string }).id);
    if (!id.success) return refuse(reply, 400, 'Not a file id');
    const [file] = await attachmentStore.load({ tenantId: req.session.tenantId, userId: req.session.userId }, [id.data]);
    if (!file) return refuse(reply, 404, 'File not found');
    // Shown as it is, never run: no scripts, no guessing the type
    reply
      .header('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'")
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, max-age=3600')
      .header('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
    if (file.data) return reply.type(file.mediaType).send(file.data);
    return reply.type('text/plain; charset=utf-8').send(file.text ?? '');
  });
}
