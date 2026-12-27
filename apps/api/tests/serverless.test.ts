import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeMetadataCatalog } from '../src/db/catalog-init.js';
import { pool } from '../src/db/pool.js';
import { PgRateLimiter } from '../src/auth/rate-limiter.js';
import { isServerless, uploadLimitMb } from '../src/serverless.js';

beforeAll(async () => {
  await initializeMetadataCatalog();
});

describe('Serverless detection', () => {
  it('is on only on Vercel, with uploads that fit its request limit', () => {
    expect(isServerless({})).toBe(false);
    expect(uploadLimitMb({})).toBe(10);
    expect(isServerless({ VERCEL: '1' })).toBe(true);
    expect(uploadLimitMb({ VERCEL: '1' })).toBe(4);
  });
});

describe('Rate limits in the database', () => {
  const key = () => `ip:test-${crypto.randomUUID()}`;

  it('shares counts between function copies, then refuses', async () => {
    const k = key();
    const [a, b] = [new PgRateLimiter(), new PgRateLimiter()];
    expect(await a.consume(k, 2, 60_000)).toMatchObject({ allowed: true, remaining: 1 });
    expect(await b.consume(k, 2, 60_000)).toMatchObject({ allowed: true, remaining: 0 });
    const refused = await a.consume(k, 2, 60_000);
    expect(refused.allowed).toBe(false);
    expect(refused.resetMs).toBeGreaterThan(50_000);
    expect(refused.resetMs).toBeLessThanOrEqual(60_000);
  });

  it('lets no more than the limit through when attempts arrive together', async () => {
    const k = key();
    const limiter = new PgRateLimiter();
    const results = await Promise.all(Array.from({ length: 15 }, () => limiter.consume(k, 5, 60_000)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });

  it('starts again when the window ends, and keeps no addresses', async () => {
    const k = key();
    const limiter = new PgRateLimiter();
    await limiter.consume(k, 1, 60_000);
    expect((await limiter.consume(k, 1, 60_000)).allowed).toBe(false);
    const hash = crypto.createHash('sha256').update(k).digest('hex');
    const ended = await pool.query(`UPDATE public.rate_limit SET reset_at = NOW() - INTERVAL '1 second' WHERE key_hash = $1`, [hash]);
    expect(ended.rowCount).toBe(1);
    expect((await limiter.consume(k, 1, 60_000)).allowed).toBe(true);
  });
});

describe('The Vercel function', () => {
  let server: http.Server;
  let base: string;

  beforeAll(async () => {
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('DATABASE_URL', process.env.DATABASE_URL || 'postgres://unused-in-tests/x');
    vi.stubEnv('COOKIE_SECRET', 'test-cookie-secret-of-32-characters!');
    vi.stubEnv('SETTINGS_ENCRYPTION_KEY', 'a'.repeat(64));
    vi.resetModules();
    const { default: handler } = await import('../src/vercel.js');
    server = http.createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    const db = await import('../src/db/pool.js');
    await Promise.all([db.pool.end(), db.directPool.end(), db.liveNotifyPool.end()]);
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('answers API requests', async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('reads request bodies and counts sign-in attempts in the database', async () => {
    const { csrfToken } = (await (await fetch(`${base}/api/auth/csrf`)).json()) as { csrfToken: string };
    const email = `nobody-${crypto.randomUUID()}@example.com`;
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken, Cookie: `csrf_token=${csrfToken}` },
      body: JSON.stringify({ email, password: 'wrong-password' }),
    });
    expect(res.status).toBe(401);
    const hash = crypto.createHash('sha256').update(`email:${email}`).digest('hex');
    const row = await pool.query(`SELECT hits FROM public.rate_limit WHERE key_hash = $1`, [hash]);
    expect(row.rows[0]?.hits).toBe(1);
  });

  it('says that live data is not available, and leaves pages to the static host', async () => {
    expect((await fetch(`${base}/api/live/push/lc_x`, { method: 'POST', body: '{}' })).status).toBe(501);
    expect((await fetch(`${base}/api/live/agent`)).status).toBe(501);
    expect((await fetch(`${base}/studio`)).status).toBe(404);
  });

  it('names the settings it needs', async () => {
    const { missingSettings } = await import('../src/vercel.js');
    expect(missingSettings({ DATABASE_URL: 'x', COOKIE_SECRET: ' ' })).toEqual(['COOKIE_SECRET', 'SETTINGS_ENCRYPTION_KEY']);
  });
});
