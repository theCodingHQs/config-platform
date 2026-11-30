import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { ASSISTANT_CHAT_LIMITS } from '@config-platform/schema';
import { buildServer } from '../src/server.js';
import { initializeMetadataCatalog } from '../src/db/catalog-init.js';
import { migrationService } from '../src/migrations/migration-service.js';
import { defaultStorageAdapter } from '../src/db/storage-adapter.js';
import { pool } from '../src/db/pool.js';
import { createTestSession, cleanupTestUser, type TestSession } from './test-session-helper.js';

const turns = (question: string) => [
  { role: 'user', text: question, steps: [], parts: [], proposals: {} },
  { role: 'assistant', text: 'An answer', steps: ['Looking at the data entities'], parts: [{ kind: 'text', text: 'An answer' }], proposals: {} },
];
const newId = () => `ac_${crypto.randomBytes(6).toString('hex')}`;

describe('Saved assistant chats', () => {
  let server: FastifyInstance;
  const tenantId = `chats_${crypto.randomBytes(3).toString('hex')}`;
  let me: TestSession;
  let colleague: TestSession;
  let editor: TestSession;

  const call = (s: TestSession, method: 'GET' | 'PUT' | 'PATCH' | 'DELETE', path: string, payload?: unknown) =>
    server.inject({ method, url: `/api/assistant/chats${path}`, headers: s.headers, ...(payload === undefined ? {} : { payload: payload as any }) });

  beforeAll(async () => {
    await initializeMetadataCatalog(pool);
    server = await buildServer();
    await server.ready();
    await migrationService.provisionTenant(tenantId, 'Chats Tenant');
    me = await createTestSession(tenantId, 'builder', 'chats_me');
    colleague = await createTestSession(tenantId, 'admin', 'chats_colleague');
    editor = await createTestSession(tenantId, 'editor', 'chats_editor');
  });

  afterAll(async () => {
    await server.close();
    for (const s of [me, colleague, editor]) await cleanupTestUser(s.userId);
    await pool.query(`DELETE FROM public.tenant WHERE id = $1`, [tenantId]);
    await pool.query(`DROP SCHEMA IF EXISTS "${defaultStorageAdapter.getTenantSchemaName(tenantId)}" CASCADE`);
  });

  it('saves a chat as it goes and opens it again, only for the person who had it', async () => {
    const id = newId();
    const saved = await call(me, 'PUT', `/${id}`, { title: 'How many orders?', turns: turns('How many orders?') });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ id, title: 'How many orders?', pinned: false, turnCount: 2 });
    // Saving again replaces it
    await call(me, 'PUT', `/${id}`, { title: 'How many orders?', turns: [...turns('How many orders?'), ...turns('And open ones?')] });
    const chat = (await call(me, 'GET', `/${id}`)).json();
    expect(chat.turnCount).toBe(4);
    expect(chat.turns[3]).toMatchObject({ role: 'assistant', parts: [{ kind: 'text', text: 'An answer' }] });

    // Someone else can't read, overwrite, pin or delete it
    expect((await call(colleague, 'GET', `/${id}`)).statusCode).toBe(404);
    expect((await call(colleague, 'GET', '')).json()).toEqual([]);
    expect((await call(colleague, 'PUT', `/${id}`, { title: 'Mine now', turns: turns('x') })).statusCode).toBe(404);
    expect((await call(colleague, 'PATCH', `/${id}`, { pinned: true })).statusCode).toBe(404);
    expect((await call(colleague, 'DELETE', `/${id}`)).statusCode).toBe(404);
    expect((await call(me, 'GET', `/${id}`)).json().title).toBe('How many orders?');

    // Only Studio users, real ids and real chats
    expect((await call(editor, 'GET', '')).statusCode).toBe(403);
    expect((await call(me, 'GET', '/not-an-id')).statusCode).toBe(400);
    expect((await call(me, 'PUT', `/${newId()}`, { title: '', turns: [] })).statusCode).toBe(400);

    expect((await call(me, 'DELETE', `/${id}`)).statusCode).toBe(200);
    expect((await call(me, 'GET', `/${id}`)).statusCode).toBe(404);
  });

  it('keeps the latest chats and every pinned one, pinned first', async () => {
    const pinnedId = newId();
    await call(me, 'PUT', `/${pinnedId}`, { title: 'Keep me', turns: turns('Keep me') });
    const pin = await call(me, 'PATCH', `/${pinnedId}`, { pinned: true, title: 'Kept chat' });
    expect(pin.json()).toMatchObject({ pinned: true, title: 'Kept chat' });

    const oldest = newId();
    await call(me, 'PUT', `/${oldest}`, { title: 'Oldest', turns: turns('Oldest') });
    for (let i = 0; i < ASSISTANT_CHAT_LIMITS.recent; i++) {
      const res = await call(me, 'PUT', `/${newId()}`, { title: `Chat ${i}`, turns: turns(`Chat ${i}`) });
      expect(res.statusCode).toBe(200);
    }
    const list = (await call(me, 'GET', '')).json();
    expect(list).toHaveLength(ASSISTANT_CHAT_LIMITS.recent + 1);
    expect(list[0]).toMatchObject({ id: pinnedId, pinned: true });
    expect(list[1].title).toBe(`Chat ${ASSISTANT_CHAT_LIMITS.recent - 1}`);
    // The oldest unpinned chat made room; the pinned one stayed although it is older
    expect(list.some((c: any) => c.id === oldest)).toBe(false);

    // There is a limit to pins too
    await pool.query(`UPDATE public.assistant_chat SET pinned = TRUE WHERE tenant_id = $1 AND user_id = $2 AND id IN (
      SELECT id FROM public.assistant_chat WHERE tenant_id = $1 AND user_id = $2 AND NOT pinned LIMIT $3)`, [tenantId, me.userId, ASSISTANT_CHAT_LIMITS.pinned - 1]);
    const unpinned = (await call(me, 'GET', '')).json().find((c: any) => !c.pinned);
    const tooMany = await call(me, 'PATCH', `/${unpinned.id}`, { pinned: true });
    expect(tooMany.statusCode).toBe(409);
    expect(tooMany.json().message).toMatch(/up to 20 chats/);
  });
});
