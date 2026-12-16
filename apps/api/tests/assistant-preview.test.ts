import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AssistantEvent } from '@config-platform/schema';
import { buildServer } from '../src/server.js';
import { initializeMetadataCatalog } from '../src/db/catalog-init.js';
import { migrationService } from '../src/migrations/migration-service.js';
import { defaultStorageAdapter } from '../src/db/storage-adapter.js';
import { pool } from '../src/db/pool.js';
import { createTestSession, cleanupTestUser, type TestSession } from './test-session-helper.js';
import { setBrainForTests, type CheckedBrain } from '../src/assistant/assistant-config.js';
import type { BrainMessage, BrainReply } from '../src/assistant/brain.js';
import { previewer } from '../src/assistant/preview-flow.js';
import { previewStore, type PreviewResult, type PreviewStore } from '../src/assistant/preview-store.js';
import { MAX_LOOKS, PREVIEW_TOOL } from '../src/assistant/preview-tool.js';
import { toolContext, type ToolOutput } from '../src/assistant/assistant-tools.js';
import { toClaudeMessages } from '../src/assistant/claude-brain.js';
import { pngFrom } from '../src/assistant/preview-routes.js';

/** A 1×1 PNG */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const drawing = { width: 200, height: 100, nodes: [{ id: 'r', kind: 'rect', attrs: { x: 0, y: 0, width: 50, height: 20, fill: 'var(--vis-blue)' } }] };

/** A store in memory: `answer` decides what the "browser" sends for each new preview */
function memoryStore(answer: (id: string) => PreviewResult | null) {
  const rows = new Map<string, PreviewResult>();
  const removed: string[] = [];
  const store: PreviewStore = {
    async create(id) {
      rows.set(id, { status: 'pending' });
    },
    async result(id) {
      if (!rows.has(id)) return null;
      const a = answer(id);
      if (a) rows.set(id, a);
      return rows.get(id)!;
    },
    async finish() {
      return 'ok';
    },
    async remove(id) {
      rows.delete(id);
      removed.push(id);
    },
  };
  return { store, removed };
}

describe('seeing a drawing (the flow)', () => {
  const visual = { name: 'Panel', kind: 'drawing' as const, definition: drawing };

  it("hands the drawing to the browser and returns the picture it sends; the row doesn't stay", async () => {
    const { store, removed } = memoryStore(() => ({ status: 'done', image: Buffer.from(PNG, 'base64'), note: 'dark mode' }));
    const events: AssistantEvent[] = [];
    const preview = previewer({ store, tenantId: 't', userId: 'u', emit: (e) => events.push(e), signal: new AbortController().signal, pollMs: 5 });
    const picture = await preview(visual, [{ ref: '<<1.id>>', definition: drawing }]);
    expect(picture).toEqual({ image: PNG, note: 'dark mode' });
    expect(events).toEqual([{ type: 'preview', request: { id: expect.stringMatching(/^apv_/), visual, symbols: [{ ref: '<<1.id>>', definition: drawing }] } }]);
    expect(removed).toHaveLength(1);
  });

  it("says why when the browser couldn't draw it, or didn't answer in time", async () => {
    const failed = memoryStore(() => ({ status: 'failed', error: 'no canvas' }));
    const signal = new AbortController().signal;
    await expect(previewer({ store: failed.store, tenantId: 't', userId: 'u', emit: () => {}, signal, pollMs: 5 })(visual, [])).rejects.toThrow(/couldn't draw it: no canvas/);
    const silent = memoryStore(() => null);
    await expect(previewer({ store: silent.store, tenantId: 't', userId: 'u', emit: () => {}, signal, pollMs: 5, waitMs: 30 })(visual, [])).rejects.toThrow(/didn't send the picture in time/);
    expect(silent.removed).toHaveLength(1);
  });
});

describe('preview_visual (the action)', () => {
  const noApi = async () => ({ status: 404, body: {} });

  it('checks the draft first, then returns the picture with what to look for; at most a few looks per question', async () => {
    const asked: unknown[] = [];
    const ctx = toolContext(noApi, undefined, async (visual, symbols) => {
      asked.push({ visual, symbols });
      return { image: PNG, note: 'light mode' };
    });
    // Not valid yet: nothing is drawn and no look is used up
    expect(await PREVIEW_TOOL.run({ visual: { definition: { width: 'wide', nodes: [] } } }, ctx)).toMatch(/isn't valid yet/);
    expect(await PREVIEW_TOOL.run({ visual: { definition: drawing }, symbols: [{ ref: '<<1.id>>', definition: { nodes: 'x' } }] }, ctx)).toMatch(/Symbol "<<1\.id>>" isn't valid yet/);
    expect(asked).toHaveLength(0);

    const withCx = { ...drawing, nodes: [...drawing.nodes, { id: 'dot', kind: 'ellipse', attrs: { cx: 5, rx: 2, ry: 2 } }] };
    const out = (await PREVIEW_TOOL.run({ visual: { name: 'Panel', kind: 'drawing', definition: withCx } }, ctx)) as ToolOutput;
    expect(out.images).toEqual([{ mediaType: 'image/png', data: PNG }]);
    expect(out.text).toMatch(/"Panel" as the app draws it \(200×100, light mode\)/);
    expect(out.text).toMatch(/ignored when drawn[\s\S]*an ellipse has no "cx"/);
    expect(asked[0]).toMatchObject({ visual: { name: 'Panel', kind: 'drawing', definition: { width: 200, mode: 'flat' } }, symbols: [] });

    for (let i = 1; i < MAX_LOOKS; i++) await PREVIEW_TOOL.run({ visual: { definition: drawing } }, ctx);
    expect(await PREVIEW_TOOL.run({ visual: { definition: drawing } }, ctx)).toMatch(new RegExp(`looked ${MAX_LOOKS} times`));
    expect(asked).toHaveLength(MAX_LOOKS);
  });

  it('can look at a saved visual by id', async () => {
    const get = async (path: string) => (path === '/visuals/vis_1' ? { status: 200, body: { name: 'Line overview', kind: 'drawing', definition: drawing } } : { status: 404, body: {} });
    const ctx = toolContext(get, undefined, async () => ({ image: PNG }));
    expect(((await PREVIEW_TOOL.run({ visualId: 'vis_1' }, ctx)) as ToolOutput).text).toMatch(/"Line overview"/);
    expect(await PREVIEW_TOOL.run({ visualId: 'vis_nope' }, ctx)).toMatch(/There is no visual "vis_nope"/);
  });

  it('puts the picture inside the action result Claude reads', () => {
    const { messages } = toClaudeMessages([
      { role: 'user', content: 'Draw it' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'preview_visual', arguments: {} }], raw: [{ type: 'tool_use', id: 'c1', name: 'preview_visual', input: {} }] },
      { role: 'tool', name: 'preview_visual', callId: 'c1', content: 'This is it', images: [{ mediaType: 'image/png', data: PNG }] },
    ]);
    expect(messages.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'c1', content: [{ type: 'text', text: 'This is it' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }] }],
    });
  });

  it('accepts only PNG pictures of a sensible size', () => {
    expect(pngFrom(PNG)?.length).toBeGreaterThan(8);
    expect(pngFrom(`data:image/png;base64,${PNG}`)).not.toBeNull();
    expect(pngFrom(Buffer.from('<svg/>').toString('base64'))).toBeNull();
  });
});

describe('seeing a drawing through the app (end to end)', () => {
  let server: FastifyInstance;
  const tenantId = `preview_${crypto.randomBytes(3).toString('hex')}`;
  let builder: TestSession;
  let other: TestSession;
  const savedEnv: Record<string, string | undefined> = {};
  const ENV_KEYS = ['ASSISTANT_BRAIN', 'ASSISTANT_ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY', 'ASSISTANT_MONTHLY_LIMIT_USD'] as const;
  const send = (s: TestSession, id: string, payload: unknown) => server.inject({ method: 'POST', url: `/api/assistant/previews/${id}`, headers: s.headers, payload: payload as any });

  beforeAll(async () => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    await initializeMetadataCatalog(pool);
    server = await buildServer();
    await server.ready();
    await migrationService.provisionTenant(tenantId, 'Preview Tenant');
    builder = await createTestSession(tenantId, 'builder', 'preview_builder');
    other = await createTestSession(tenantId, 'builder', 'preview_other');
  });

  afterEach(() => setBrainForTests(null));

  afterAll(async () => {
    for (const k of ENV_KEYS) if (savedEnv[k] !== undefined) process.env[k] = savedEnv[k];
    else delete process.env[k];
    await server.close();
    await cleanupTestUser(builder.userId);
    await cleanupTestUser(other.userId);
    await pool.query(`DELETE FROM public.tenant WHERE id = $1`, [tenantId]);
    await pool.query(`DROP SCHEMA IF EXISTS "${defaultStorageAdapter.getTenantSchemaName(tenantId)}" CASCADE`);
  });

  it('the assistant asks to see its draft, the browser sends the picture, and the assistant gets it', async () => {
    process.env.ASSISTANT_BRAIN = 'claude';
    process.env.ASSISTANT_ANTHROPIC_API_KEY = 'sk-ant-test';
    const seen: BrainMessage[][] = [];
    const replies: BrainReply[] = [
      { text: '', toolCalls: [{ id: 'c1', name: 'preview_visual', arguments: { visual: { name: 'Panel', kind: 'drawing', definition: drawing } } }] },
      { text: 'It looks right.', toolCalls: [] },
    ];
    const brain: CheckedBrain = {
      model: 'Claude Opus 5.5',
      problem: async () => null,
      async reply(messages, _tools, onText) {
        seen.push(structuredClone(messages));
        const next = replies.shift()!;
        if (next.text) onText(next.text);
        return next;
      },
    };
    setBrainForTests(brain);

    const answer = server.inject({ method: 'POST', url: '/api/assistant/chat', headers: builder.headers, payload: { messages: [{ role: 'user', content: 'Draw a panel' }] } });
    // The "browser": waits for the request, refuses to answer for someone else, then sends the picture
    let id = '';
    for (let i = 0; i < 100 && !id; i++) {
      const row = await pool.query<{ id: string }>(`SELECT id FROM public.assistant_preview WHERE user_id = $1 AND status = 'pending'`, [builder.userId]);
      id = row.rows[0]?.id ?? '';
      if (!id) await new Promise((r) => setTimeout(r, 50));
    }
    expect(id).toMatch(/^apv_/);
    expect((await send(other, id, { image: PNG })).statusCode).toBe(404);
    expect((await send(builder, id, { image: Buffer.from('not a png').toString('base64') })).statusCode).toBe(400);
    expect((await send(builder, id, { image: PNG, note: 'light mode' })).statusCode).toBe(200);
    expect((await send(builder, id, { image: PNG })).statusCode).toBe(409);

    const res = await answer;
    const events = res.payload.trim().split('\n').map((l) => JSON.parse(l)) as AssistantEvent[];
    expect(events).toContainEqual({ type: 'preview', request: { id, visual: { name: 'Panel', kind: 'drawing', definition: expect.objectContaining({ width: 200, height: 100 }) }, symbols: [] } });
    expect(events).toContainEqual({ type: 'step', text: 'Looking at the drawing' });
    expect(events.at(-1)).toEqual({ type: 'done' });
    // The second turn shows Claude the picture inside the action's result
    const result = seen[1].at(-1) as Extract<BrainMessage, { role: 'tool' }>;
    expect(result.images).toEqual([{ mediaType: 'image/png', data: PNG }]);
    expect(result.content).toMatch(/200×100, light mode/);
    // Nothing is kept once the assistant has it
    expect((await pool.query(`SELECT 1 FROM public.assistant_preview WHERE id = $1`, [id])).rowCount).toBe(0);
  });

  it('answers 404 for pictures nobody asked for', async () => {
    expect((await send(builder, 'apv_doesnotexist01', { image: PNG })).statusCode).toBe(404);
    await previewStore.create('apv_manualrow0001', tenantId, builder.userId);
    expect((await send(builder, 'apv_manualrow0001', { error: 'no canvas' })).statusCode).toBe(200);
    expect(await previewStore.result('apv_manualrow0001')).toEqual({ status: 'failed', error: 'no canvas' });
    await previewStore.remove('apv_manualrow0001');
  });
});
