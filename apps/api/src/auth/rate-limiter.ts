/**
 * Rate Limiter interface, with an in-memory implementation (one server) and one in Postgres
 * (serverless, where each copy of the function has its own memory).
 */

import type { FastifyRequest, FastifyReply } from 'fastify';
import crypto from 'node:crypto';
import { pool } from '../db/pool.js';
import { isServerless } from '../serverless.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
}

export class MemoryRateLimiter implements RateLimiter {
  private hits: Map<string, number[]> = new Map();

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - windowMs;
    const timestamps = (this.hits.get(key) || []).filter((t) => t > windowStart);

    if (timestamps.length >= limit) {
      const oldest = timestamps[0];
      const resetMs = oldest + windowMs - now;
      this.hits.set(key, timestamps);
      return { allowed: false, remaining: 0, resetMs: Math.max(0, resetMs) };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);
    return { allowed: true, remaining: limit - timestamps.length, resetMs: windowMs };
  }

  // Clear for tests
  reset(): void {
    this.hits.clear();
  }
}

/**
 * Counts in the database, so every copy of a serverless function sees the same attempts. The
 * window starts at the first attempt and refused attempts don't lengthen it. Keys hold IP and
 * email addresses, so only their hash is stored.
 */
export class PgRateLimiter implements RateLimiter {
  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    // One statement, so attempts at the same moment can't both take the last place
    const taken = await pool.query<{ hits: number; reset_ms: string }>(
      `INSERT INTO public.rate_limit AS r (key_hash, hits, reset_at)
       VALUES ($1, 1, NOW() + $3 * INTERVAL '1 millisecond')
       ON CONFLICT (key_hash) DO UPDATE SET
         hits = CASE WHEN r.reset_at <= NOW() THEN 1 ELSE r.hits + 1 END,
         reset_at = CASE WHEN r.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE r.reset_at END
       WHERE r.reset_at <= NOW() OR r.hits < $2
       RETURNING hits, EXTRACT(EPOCH FROM reset_at - NOW()) * 1000 AS reset_ms`,
      [hash, limit, windowMs]
    );
    const row = taken.rows[0];
    if (row) {
      // A new window: a good moment to clear out finished ones
      if (row.hits === 1) await pool.query(`DELETE FROM public.rate_limit WHERE reset_at < NOW()`);
      return { allowed: true, remaining: Math.max(0, limit - row.hits), resetMs: Number(row.reset_ms) };
    }
    const full = await pool.query<{ reset_ms: string }>(
      `SELECT EXTRACT(EPOCH FROM reset_at - NOW()) * 1000 AS reset_ms FROM public.rate_limit WHERE key_hash = $1`,
      [hash]
    );
    return { allowed: false, remaining: 0, resetMs: Math.max(0, Number(full.rows[0]?.reset_ms ?? 0)) };
  }
}

export const defaultRateLimiter: RateLimiter = isServerless() ? new PgRateLimiter() : new MemoryRateLimiter();

/**
 * Extracts client IP from request.
 */
export function getClientIp(req: FastifyRequest): string {
  return req.ip || req.socket.remoteAddress || 'unknown-ip';
}

/**
 * Extracts and normalizes email from request body or query.
 */
export function getRequestEmail(req: FastifyRequest, explicitEmail?: string): string | null {
  const email = (explicitEmail || (req.body as any)?.email || (req.query as any)?.email || '').trim().toLowerCase();
  return email || null;
}

/**
 * Builds composite key for backward compatibility if needed.
 */
export function buildRateLimitKey(req: FastifyRequest, email?: string): string {
  const ip = getClientIp(req);
  return email ? `${ip}:${email.trim().toLowerCase()}` : `ip:${ip}`;
}

export interface RateLimitOptions {
  ipLimit?: number;
  emailLimit?: number;
  windowMs?: number;
}

/**
 * Creates a Fastify preHandler hook for separate rate limiting:
 * Separately limits by IP key ('ip:<ip>') and by Email key ('email:<email>').
 */
export function createRateLimitHook(
  ipLimit: number = 30,
  windowMs: number = 15 * 60 * 1000,
  limiter: RateLimiter = defaultRateLimiter,
  emailLimit: number = 10
) {
  return async function rateLimitHook(req: FastifyRequest, reply: FastifyReply) {
    const ip = getClientIp(req);
    const email = getRequestEmail(req);

    // 1. Check IP rate limit separately
    const ipKey = `ip:${ip}`;
    const ipRes = await limiter.consume(ipKey, ipLimit, windowMs);
    reply.header('X-RateLimit-IP-Remaining', ipRes.remaining);

    if (!ipRes.allowed) {
      reply.header('Retry-After', Math.ceil(ipRes.resetMs / 1000));
      return reply.status(429).send({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Rate limit exceeded for IP. Please try again later.',
      });
    }

    // 2. Check Email rate limit separately if email is provided
    if (email) {
      const emailKey = `email:${email}`;
      const emailRes = await limiter.consume(emailKey, emailLimit, windowMs);
      reply.header('X-RateLimit-Email-Remaining', emailRes.remaining);

      if (!emailRes.allowed) {
        reply.header('Retry-After', Math.ceil(emailRes.resetMs / 1000));
        return reply.status(429).send({
          statusCode: 429,
          error: 'Too Many Requests',
          message: 'Rate limit exceeded for this email address. Please try again later.',
        });
      }
    }
  };
}
