/**
 * Where devices and edge agents would send live data, on a serverless host: live connections need
 * a server that keeps running, so senders are told plainly instead of their data being dropped.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export const LIVE_UNAVAILABLE = 'Live data is not available on this deployment: it needs a server that keeps running';

export async function liveUnavailableRoutes(fastify: FastifyInstance) {
  const refuse = async (_req: FastifyRequest, reply: FastifyReply) =>
    reply.status(501).send({ statusCode: 501, error: 'Not Implemented', message: LIVE_UNAVAILABLE });
  fastify.post('/live/push/:connectionId', refuse);
  fastify.get('/live/agent', refuse);
  fastify.get('/live/socket', refuse);
}
