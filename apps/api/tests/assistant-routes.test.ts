import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { initializeMetadataCatalog } from '../src/db/catalog-init.js';
import { migrationService } from '../src/migrations/migration-service.js';
import { defaultStorageAdapter } from '../src/db/storage-adapter.js';
import { pool } from '../src/db/pool.js';
import { createTestSession, cleanupTestUser, type TestSession } from './test-session-helper.js';
import { ASSISTANT_RULES } from '../src/assistant/system-prompt.js';
import { setBrainForTests, type CheckedBrain } from '../src/assistant/assistant-config.js';
import type { BrainMessage, BrainReply } from '../src/assistant/brain.js';
import { usageMonth } from '../src/assistant/assistant-usage.js';

/** Stands in for Claude: plays back replies and keeps what it was shown */
function scriptedBrain(replies: BrainReply[]): CheckedBrain & { seen: BrainMessage[][] } {
  const seen: BrainMessage[][] = [];
  return {
    model: 'Claude Opus 5.5',
    seen,
    problem: async () => null,
    async reply(messages, _tools, onText) {
      seen.push(structuredClone(messages));
      const next = replies.shift() ?? { text: 'No more script.', toolCalls: [] };
      if (next.text) onText(next.text);
      return next;
    },
  };
}

const lines = (payload: string) => payload.trim().split('\n').map((l) => JSON.parse(l));
const ENV_KEYS = ['ASSISTANT_BRAIN', 'ASSISTANT_ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY', 'ASSISTANT_MONTHLY_LIMIT_USD'] as const;

describe('Studio assistant API', () => {
  let server: FastifyInstance;
  const tenantId = `assist_${crypto.randomBytes(3).toString('hex')}`;
  let builder: TestSession;
  let editor: TestSession;
  const savedEnv: Record<string, string | undefined> = {};

  const ask = (s: TestSession, payload: unknown) => server.inject({ method: 'POST', url: '/api/assistant/chat', headers: s.headers, payload: payload as any });
  const status = async (s: TestSession) => (await server.inject({ method: 'GET', url: '/api/assistant/status', headers: s.headers })).json();
  const turnOn = (limit?: string) => {
    process.env.ASSISTANT_BRAIN = 'claude';
    process.env.ASSISTANT_ANTHROPIC_API_KEY = 'sk-ant-test';
    if (limit !== undefined) process.env.ASSISTANT_MONTHLY_LIMIT_USD = limit;
  };

  beforeAll(async () => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    await initializeMetadataCatalog(pool);
    server = await buildServer();
    await server.ready();
    await migrationService.provisionTenant(tenantId, 'Assistant Tenant');
    await migrationService.createEntity(tenantId, {
      name: 'task',
      label: 'Task',
      fields: [
        { name: 'title', label: 'Title', type: 'text', required: true },
        { name: 'hours', label: 'Hours', type: 'number' },
      ],
    });
    builder = await createTestSession(tenantId, 'builder', 'assist_builder');
    editor = await createTestSession(tenantId, 'editor', 'assist_editor');
    for (const [title, hours] of [['Paint', 2], ['Pack', 3], ['Ship', 5]] as const) {
      const res = await server.inject({ method: 'POST', url: '/api/entities/task/records', headers: builder.headers, payload: { title, hours } });
      expect(res.statusCode).toBe(201);
    }
  });

  afterEach(() => {
    setBrainForTests(null);
    for (const k of ENV_KEYS) delete process.env[k];
  });

  afterAll(async () => {
    for (const k of ENV_KEYS) if (savedEnv[k] !== undefined) process.env[k] = savedEnv[k];
    await server.close();
    await cleanupTestUser(builder.userId);
    await cleanupTestUser(editor.userId);
    await pool.query(`DELETE FROM public.tenant WHERE id = $1`, [tenantId]);
    await pool.query(`DROP SCHEMA IF EXISTS "${defaultStorageAdapter.getTenantSchemaName(tenantId)}" CASCADE`);
  });

  it('is off unless the server turns it on, and says when the Claude key is missing', async () => {
    expect(await status(builder)).toEqual({ available: false, brain: 'off' });
    expect((await ask(builder, { messages: [{ role: 'user', content: 'hi' }] })).statusCode).toBe(409);

    process.env.ASSISTANT_BRAIN = 'claude';
    expect(await status(builder)).toMatchObject({ available: true, brain: 'claude', problem: expect.stringMatching(/No Claude API key/) });
    const noKey = await ask(builder, { messages: [{ role: 'user', content: 'hi' }] });
    expect(noKey.statusCode).toBe(409);
    expect(noKey.json().message).toMatch(/No Claude API key/);
  });

  it('answers a data question by reading the real records as the person asking, and records the cost', async () => {
    turnOn();
    const brain = scriptedBrain([
      { text: '', toolCalls: [{ id: 't1', name: 'list_entities', arguments: {} }], usage: { inputTokens: 3000, outputTokens: 50, costUsd: 0.013 } },
      {
        text: '',
        toolCalls: [{ id: 't2', name: 'summarize_records', arguments: { entity: 'Task', op: 'sum', field: 'hours', filters: [{ field: 'hours', op: 'gte', value: 3 }] } }],
        usage: { inputTokens: 3200, outputTokens: 60, costUsd: 0.014 },
      },
      { text: 'The tasks with 3 or more hours add up to 8 hours.', toolCalls: [], usage: { inputTokens: 3400, outputTokens: 40, costUsd: 0.015 } },
    ]);
    setBrainForTests(brain);
    expect(await status(builder)).toEqual({ available: true, brain: 'claude', model: 'Claude Opus 5.5' });

    const res = await ask(builder, { messages: [{ role: 'user', content: 'How many hours are the bigger tasks?' }], screen: '/studio/data' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/x-ndjson/);
    expect(lines(res.payload)).toEqual([
      { type: 'step', text: 'Looking at the data entities' },
      { type: 'step', text: 'Totalling Task' },
      { type: 'text', text: 'The tasks with 3 or more hours add up to 8 hours.' },
      { type: 'done' },
    ]);

    // The unchanging rules first, the question, then this question's situation; then the real results
    const [first, , third] = brain.seen;
    expect(first[0]).toEqual({ role: 'system', content: ASSISTANT_RULES });
    expect(first[1]).toEqual({ role: 'user', content: 'How many hours are the bigger tasks?' });
    expect(first[2].role).toBe('system');
    expect(first[2].content).toMatch(/^Today is \d{4}-\d{2}-\d{2}\. The person is signed in as builder in the workspace "Assistant Tenant"\. They have open: Studio > Data Entities\.$/);
    const results = third.filter((m) => m.role === 'tool').map((m) => m.content);
    expect(results[0]).toBe('task (3 records): title (text), hours (number)');
    expect(results[1]).toBe('Total of hours in task where hours ≥ 3: 8.');

    // The question's cost is added to the workspace's month
    await expect.poll(async () => (await pool.query('SELECT questions, cost_usd FROM public.assistant_usage WHERE tenant_id = $1 AND month = $2', [tenantId, usageMonth()])).rows[0]).toEqual({
      questions: 1,
      cost_usd: '0.042000',
    });
  });

  it('stops answering when the workspace has used its monthly budget', async () => {
    turnOn('0.04');
    setBrainForTests(scriptedBrain([]));
    // The question above cost $0.042, more than this $0.04 limit
    const res = await ask(builder, { messages: [{ role: 'user', content: 'hi' }] });
    expect(res.statusCode).toBe(429);
    expect(res.json().message).toMatch(/used its assistant budget for this month \(\$0\.04\)/);
    // 0 means no limit
    process.env.ASSISTANT_MONTHLY_LIMIT_USD = '0';
    expect((await ask(builder, { messages: [{ role: 'user', content: 'hi' }] })).statusCode).toBe(200);
  });

  /** The proposal waiting in this workspace (the chat stream stays open until it is answered) */
  const waitingProposal = async () => {
    let id: string | undefined;
    await expect
      .poll(async () => {
        id = (await pool.query(`SELECT id FROM public.assistant_proposal WHERE tenant_id = $1 AND status = 'pending'`, [tenantId])).rows[0]?.id;
        return id;
      }, { timeout: 10_000 })
      .toBeTruthy();
    return id!;
  };
  const decide = (s: TestSession, id: string, apply: boolean) =>
    server.inject({ method: 'POST', url: `/api/assistant/proposals/${id}/decision`, headers: s.headers, payload: { apply } });

  it('builds what the person applies: a folder, a page from a starter in it, and publishes the page', async () => {
    turnOn('0');
    const brain = scriptedBrain([
      {
        text: '',
        toolCalls: [
          {
            id: 'p1',
            name: 'propose_changes',
            arguments: {
              title: 'Task page in a Planning folder',
              changes: [
                { method: 'POST', path: '/pages/navigation/folders', body: { name: 'Planning' }, summary: 'A Planning folder' },
                {
                  method: 'POST',
                  path: '/pages',
                  body: { name: 'Task list', route: '/task-list', folderId: '<<1.id>>', draft: { $starter: 'page', template: 'CRUD list', entity: 'task', route: '/task-list' } },
                  summary: 'A page to add, find and change tasks',
                },
                { method: 'POST', path: '/pages/<<2.id>>/publish', summary: 'Publish it' },
              ],
            },
          },
        ],
      },
      { text: 'Done: the Task list page is in Planning.', toolCalls: [] },
    ]);
    setBrainForTests(brain);
    const chat = ask(builder, { messages: [{ role: 'user', content: 'Make a page for tasks in a Planning folder' }] });
    const id = await waitingProposal();

    // Only the person who asked can answer, and only once
    const other = await createTestSession(tenantId, 'builder', 'assist_other');
    try {
      expect((await decide(other, id, true)).statusCode).toBe(404);
    } finally {
      await cleanupTestUser(other.userId);
    }
    expect((await decide(builder, id, true)).statusCode).toBe(200);
    expect((await decide(builder, id, false)).statusCode).toBe(409);

    const events = lines((await chat).payload).filter((e) => e.type !== 'ping');
    expect(events[0]).toEqual({ type: 'step', text: 'Preparing changes: Task page in a Planning folder' });
    expect(events[1]).toMatchObject({ type: 'proposal', proposal: { id, title: 'Task page in a Planning folder' } });
    expect(events[1].proposal.changes.map((c: any) => c.action)).toEqual(['Create a navigation folder', 'Create a page', 'Publish a page (people see the draft from now on)']);
    expect(events[2]).toEqual({ type: 'proposal-result', id, status: 'applied', results: [expect.objectContaining({ ok: true }), expect.objectContaining({ ok: true }), expect.objectContaining({ ok: true })] });
    expect(events.slice(3)).toEqual([{ type: 'text', text: 'Done: the Task list page is in Planning.' }, { type: 'done' }]);
    expect(brain.seen[1].at(-1)?.content).toMatch(/^The person applied the changes; all of them worked\./);

    // It really exists, published, in the new folder
    const pages = (await server.inject({ method: 'GET', url: '/api/pages', headers: builder.headers })).json();
    const page = pages.find((p: any) => p.name === 'Task list');
    expect(page).toMatchObject({ hasPublished: true });
    const nav = (await server.inject({ method: 'GET', url: '/api/pages/navigation', headers: builder.headers })).json();
    expect(nav.folders.find((f: any) => f.id === nav.pages.find((p: any) => p.id === page.id)?.folderId)?.name).toBe('Planning');
    expect((await pool.query(`SELECT status, results FROM public.assistant_proposal WHERE id = $1`, [id])).rows[0].status).toBe('applied');
  });

  it('changes nothing when the person declines, and stops a question that costs too much', async () => {
    turnOn('0');
    setBrainForTests(
      scriptedBrain([
        { text: '', toolCalls: [{ id: 'd1', name: 'propose_changes', arguments: { title: 'Remove Task', changes: [{ method: 'DELETE', path: '/schema/entities/task', body: { expectedVersion: 1 }, summary: 'Delete Task and its records' }] } }] },
        { text: 'All right, nothing was deleted.', toolCalls: [] },
      ])
    );
    const chat = ask(builder, { messages: [{ role: 'user', content: 'Delete the task entity' }] });
    const id = await waitingProposal();
    expect((await decide(builder, id, false)).statusCode).toBe(200);
    const events = lines((await chat).payload).filter((e) => e.type !== 'ping');
    expect(events[1].proposal.changes[0]).toMatchObject({ action: 'Delete an entity and all its records', danger: true });
    expect(events[2]).toEqual({ type: 'proposal-result', id, status: 'declined' });
    expect((await server.inject({ method: 'GET', url: '/api/entities/task/records', headers: builder.headers })).statusCode).toBe(200);

    // One question may spend at most $1
    setBrainForTests(
      scriptedBrain([{ text: '', toolCalls: [{ id: 'x', name: 'list_entities', arguments: {} }], usage: { inputTokens: 200_000, outputTokens: 10_000, costUsd: 1.05 } }])
    );
    const costly = lines((await ask(builder, { messages: [{ role: 'user', content: 'Review everything' }] })).payload);
    expect(costly.at(-1)).toEqual({ type: 'error', message: expect.stringMatching(/This question has used its limit of \$1\.00/) });
  });

  it('is only for Studio users, and checks the question', async () => {
    turnOn();
    setBrainForTests(scriptedBrain([]));
    expect(await status(editor)).toMatchObject({ available: false });
    expect((await ask(editor, { messages: [{ role: 'user', content: 'hi' }] })).statusCode).toBe(403);
    expect((await ask(builder, { messages: [] })).statusCode).toBe(400);
    expect((await ask(builder, { messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }] })).statusCode).toBe(400);
  });
});
