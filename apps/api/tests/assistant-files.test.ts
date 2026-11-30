import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import Anthropic from '@anthropic-ai/sdk';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { initializeMetadataCatalog } from '../src/db/catalog-init.js';
import { migrationService } from '../src/migrations/migration-service.js';
import { defaultStorageAdapter } from '../src/db/storage-adapter.js';
import { pool } from '../src/db/pool.js';
import { createTestSession, cleanupTestUser, type TestSession } from './test-session-helper.js';
import { readAttachment, pdfPages } from '../src/assistant/attachments.js';
import { linksIn } from '../src/assistant/question-attachments.js';
import { userContent, withoutLinks } from '../src/assistant/claude-attachments.js';
import { ClaudeBrain, type ClaudeClient } from '../src/assistant/claude-brain.js';
import { setBrainForTests, type CheckedBrain } from '../src/assistant/assistant-config.js';
import type { BrainMessage, BrainReply } from '../src/assistant/brain.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const pdf = (pages: number) => Buffer.from(`%PDF-1.4\n${Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj << /Type /Page >> endobj`).join('\n')}\n<< /Type /Pages /Count ${pages} >>\n%%EOF`);

async function workbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Machines');
  sheet.addRow(['Machine', 'Line', 'Hours']);
  sheet.addRow(['Press 1', 'Line 1', 12]);
  sheet.addRow(['Lathe, big', 'Line 2', 8]);
  wb.addWorksheet('Shifts').addRow(['Shift']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('reading attached files', () => {
  it('takes pictures and PDFs as they are, and turns sheets and text into text', async () => {
    expect(await readAttachment(PNG, 'screen.png')).toMatchObject({ kind: 'image', mediaType: 'image/png', data: PNG });
    // The kind comes from the first bytes, not the name
    expect(await readAttachment(PNG, 'not-really.pdf')).toMatchObject({ kind: 'image' });
    expect(await readAttachment(pdf(3), 'spec.pdf')).toMatchObject({ kind: 'pdf', mediaType: 'application/pdf', note: '3 pages' });
    expect(pdfPages(pdf(12))).toBe(12);

    const sheet = await readAttachment(await workbook(), 'machines.xlsx');
    expect(sheet.kind).toBe('sheet');
    expect(sheet.text).toContain('Sheet "Machines" (2 rows):\nMachine,Line,Hours\nPress 1,Line 1,12\n"Lathe, big",Line 2,8');
    expect(sheet.text).toContain('Sheet "Shifts" (0 rows)');
    const csv = await readAttachment(Buffer.from('name,qty\nBolt,4\n'), 'parts.csv');
    expect(csv).toMatchObject({ kind: 'sheet', text: 'Table (1 rows):\nname,qty\nBolt,4' });
    expect(await readAttachment(Buffer.from('# Plan\nTwo lines'), 'plan.md')).toMatchObject({ kind: 'text', text: '# Plan\nTwo lines' });
  });

  it('says plainly what it can not use', async () => {
    await expect(readAttachment(Buffer.alloc(0), 'x.png')).rejects.toThrow('The file is empty');
    await expect(readAttachment(pdf(41), 'big.pdf')).rejects.toThrow(/up to 40 pages \(this one has 41\)/);
    await expect(readAttachment(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'huge.png')).rejects.toThrow(/Images can be up to 5 MB/);
    await expect(readAttachment(Buffer.from('PK\u0003\u0004 not a document'), 'report.docx')).rejects.toThrow(/save them as PDF first/);
    await expect(readAttachment(Buffer.from('a\u0000b'), 'notes.txt')).rejects.toThrow(/doesn't look like a text file/);
    const long = await readAttachment(Buffer.from('x'.repeat(70_000)), 'long.txt');
    expect(long.text).toHaveLength(60_000);
    expect(long.note).toBe('only the start is used');
  });
});

describe('pictures and PDFs linked in a question', () => {
  it('finds https links to pictures and PDFs, without the punctuation after them', () => {
    expect(linksIn('Make it like https://cdn.example.com/256/12900/12900646.png, please. Also https://x.org/a/spec.PDF?v=2.')).toEqual([
      { url: 'https://cdn.example.com/256/12900/12900646.png', pdf: false },
      { url: 'https://x.org/a/spec.PDF?v=2', pdf: true },
    ]);
    expect(linksIn('http://plain.example/a.png and https://example.com/page and (https://e.com/i.webp)')).toEqual([{ url: 'https://e.com/i.webp', pdf: false }]);
  });

  it('sends files before the words, and swaps a link Claude could not open for a note', async () => {
    const content = userContent('Rebuild this', [
      { kind: 'image', name: 'a.png', mediaType: 'image/png', data: 'AAAA' },
      { kind: 'pdf', name: 'spec.pdf', data: 'BBBB' },
      { kind: 'text', name: 'parts.csv', text: 'name,qty' },
      { kind: 'link', url: 'https://e.com/i.png', pdf: false },
    ]);
    expect(content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'BBBB' }, title: 'spec.pdf' },
      { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'name,qty' }, title: 'parts.csv' },
      { type: 'image', source: { type: 'url', url: 'https://e.com/i.png' } },
      { type: 'text', text: 'Rebuild this' },
    ]);
    const [message] = withoutLinks([{ role: 'user', content: content as any }], new Set(['https://e.com/i.png']));
    expect((message.content as any[])[3]).toEqual({ type: 'text', text: "(The picture at https://e.com/i.png couldn't be opened; say so.)" });

    // Claude says it couldn't download the link: the question is asked again without it
    const requests: any[] = [];
    const script: Array<() => any> = [
      () => {
        throw new Anthropic.BadRequestError(400, { error: { message: 'Unable to download the file. Please verify the URL and try again.' } }, undefined, new Headers());
      },
      () => ({ content: [{ type: 'text', text: "I couldn't open that picture." }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }),
    ];
    const client = {
      beta: { messages: { stream: (params: any) => (requests.push(structuredClone(params)), { on() { return this; }, finalMessage: async () => script.shift()!() }) } },
      models: { retrieve: async () => ({}) },
    } as unknown as ClaudeClient;
    const brain = new ClaudeBrain(client);
    const reply = await brain.reply([{ role: 'user', content: 'Like this', attachments: [{ kind: 'link', url: 'https://e.com/i.png', pdf: false }] }], [], () => {}, new AbortController().signal);
    expect(reply.text).toBe("I couldn't open that picture.");
    expect(requests[0].messages[0].content[0]).toEqual({ type: 'image', source: { type: 'url', url: 'https://e.com/i.png' } });
    expect(requests[1].messages[0].content[0].type).toBe('text');
  });
});

/** A stand-in for Claude that keeps what it was shown */
function scriptedBrain(replies: BrainReply[]): CheckedBrain & { seen: BrainMessage[][] } {
  const seen: BrainMessage[][] = [];
  return {
    model: 'Claude Opus 5.5',
    seen,
    problem: async () => null,
    async reply(messages, _tools, onText) {
      seen.push(structuredClone(messages));
      const next = replies.shift() ?? { text: 'Done.', toolCalls: [] };
      if (next.text) onText(next.text);
      return next;
    },
  };
}

function multipart(fields: Record<string, string>, file: { name: string; data: Buffer }) {
  const boundary = `----asst${crypto.randomBytes(6).toString('hex')}`;
  const parts = Object.entries(fields).map(([k, v]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

describe('attaching files to a chat', () => {
  let server: FastifyInstance;
  const tenantId = `files_${crypto.randomBytes(3).toString('hex')}`;
  let me: TestSession;
  let colleague: TestSession;
  const chatId = `ac_${crypto.randomBytes(6).toString('hex')}`;
  const ENV = ['ASSISTANT_BRAIN', 'ASSISTANT_ANTHROPIC_API_KEY', 'ASSISTANT_MONTHLY_LIMIT_USD'] as const;
  const saved: Record<string, string | undefined> = {};

  const upload = (s: TestSession, name: string, data: Buffer, chat = chatId) => {
    const body = multipart({ chatId: chat }, { name, data });
    return server.inject({ method: 'POST', url: '/api/assistant/files', headers: { ...s.headers, 'content-type': body.contentType }, payload: body.payload });
  };

  beforeAll(async () => {
    for (const k of ENV) saved[k] = process.env[k];
    await initializeMetadataCatalog(pool);
    server = await buildServer();
    await server.ready();
    await migrationService.provisionTenant(tenantId, 'Files Tenant');
    me = await createTestSession(tenantId, 'builder', 'files_me');
    colleague = await createTestSession(tenantId, 'builder', 'files_colleague');
  });
  afterEach(() => setBrainForTests(null));
  afterAll(async () => {
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await server.close();
    await cleanupTestUser(me.userId);
    await cleanupTestUser(colleague.userId);
    await pool.query(`DELETE FROM public.tenant WHERE id = $1`, [tenantId]);
    await pool.query(`DROP SCHEMA IF EXISTS "${defaultStorageAdapter.getTenantSchemaName(tenantId)}" CASCADE`);
  });

  it('keeps a file for its chat, shows it only to the person who attached it, and sends it with questions', async () => {
    const picture = await upload(me, 'design.png', PNG);
    expect(picture.statusCode).toBe(200);
    expect(picture.json()).toMatchObject({ name: 'design.png', kind: 'image', size: PNG.length });
    const sheet = (await upload(me, 'machines.xlsx', await workbook())).json();
    expect(sheet).toMatchObject({ kind: 'sheet' });
    expect((await upload(me, 'report.docx', Buffer.from('PK\u0003\u0004 nope'))).json().message).toMatch(/save them as PDF/);
    expect((await upload(me, 'x.png', PNG, 'not-a-chat')).statusCode).toBe(400);

    const shown = await server.inject({ method: 'GET', url: `/api/assistant/files/${picture.json().id}`, headers: me.headers });
    expect(shown.statusCode).toBe(200);
    expect(shown.headers['content-type']).toBe('image/png');
    expect(shown.headers['x-content-type-options']).toBe('nosniff');
    expect(shown.rawPayload.equals(PNG)).toBe(true);
    expect((await server.inject({ method: 'GET', url: `/api/assistant/files/${picture.json().id}`, headers: colleague.headers })).statusCode).toBe(404);

    // The question goes to the brain with the files; a later question still has them
    process.env.ASSISTANT_BRAIN = 'claude';
    process.env.ASSISTANT_ANTHROPIC_API_KEY = 'sk-ant-test';
    process.env.ASSISTANT_MONTHLY_LIMIT_USD = '0';
    const brain = scriptedBrain([{ text: 'A press line.', toolCalls: [] }, { text: 'Yes.', toolCalls: [] }]);
    setBrainForTests(brain);
    const first = [{ role: 'user', content: 'Rebuild this design', attachments: [picture.json().id, sheet.id] }];
    expect((await server.inject({ method: 'POST', url: '/api/assistant/chat', headers: me.headers, payload: { messages: first } })).statusCode).toBe(200);
    const asked = brain.seen[0].find((m) => m.role === 'user') as Extract<BrainMessage, { role: 'user' }>;
    expect(asked.attachments?.map((a) => a.kind)).toEqual(['image', 'text']);
    expect(asked.attachments?.[0]).toMatchObject({ kind: 'image', mediaType: 'image/png', data: PNG.toString('base64') });
    expect((asked.attachments?.[1] as any).text).toContain('Press 1,Line 1,12');

    const later = [...first, { role: 'assistant', content: 'A press line.' }, { role: 'user', content: 'Same colours as the picture?' }];
    await server.inject({ method: 'POST', url: '/api/assistant/chat', headers: me.headers, payload: { messages: later } });
    expect((brain.seen[1].find((m) => m.role === 'user') as any).attachments).toHaveLength(2);

    // Someone else's file ids are no use
    setBrainForTests(scriptedBrain([{ text: 'ok', toolCalls: [] }]));
    const stolen = scriptedBrain([{ text: 'ok', toolCalls: [] }]);
    setBrainForTests(stolen);
    await server.inject({ method: 'POST', url: '/api/assistant/chat', headers: colleague.headers, payload: { messages: [{ role: 'user', content: 'Show me', attachments: [picture.json().id] }] } });
    const theirs = stolen.seen[0].find((m) => m.role === 'user') as any;
    expect(theirs.attachments).toBeUndefined();
    expect(theirs.content).toMatch(/no longer available/);

    // The files go with their chat
    await server.inject({ method: 'PUT', url: `/api/assistant/chats/${chatId}`, headers: me.headers, payload: { title: 'Design', turns: [{ role: 'user', text: 'Rebuild this design' }] } });
    expect((await server.inject({ method: 'DELETE', url: `/api/assistant/chats/${chatId}`, headers: me.headers })).statusCode).toBe(200);
    expect((await server.inject({ method: 'GET', url: `/api/assistant/files/${picture.json().id}`, headers: me.headers })).statusCode).toBe(404);
  });
});
