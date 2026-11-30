import { describe, it, expect } from 'vitest';
import type { AssistantEvent } from '@config-platform/schema';
import { runAssistant } from '../src/assistant/assistant-loop.js';
import { BrainError, type Brain, type BrainMessage, type BrainReply, type BrainTool } from '../src/assistant/brain.js';
import { ASSISTANT_TOOLS, filterQuery, summaryText, toolContext, type AssistantTool, type ApiGet } from '../src/assistant/assistant-tools.js';
import { manualFor, topicsFor } from '../src/assistant/manual-lookup.js';
import { compactJson } from '../src/assistant/compact.js';
import { readManual, MANUAL_TOPIC_NAMES } from '../src/assistant/app-manual.js';
import { describeScreen } from '../src/assistant/screen-context.js';

/** A brain that plays back fixed replies and remembers what it was shown */
function scriptedBrain(replies: Array<BrainReply | Error>): Brain & { seen: BrainMessage[][]; toolsOffered: BrainTool[][] } {
  const seen: BrainMessage[][] = [];
  const toolsOffered: BrainTool[][] = [];
  return {
    model: 'test-brain',
    seen,
    toolsOffered,
    async reply(messages, tools, onText) {
      seen.push(structuredClone(messages));
      toolsOffered.push(tools);
      const next = replies.shift() ?? { text: '', toolCalls: [] };
      if (next instanceof Error) throw next;
      if (next.text) onText(next.text);
      return next;
    },
  };
}

const echoTool: AssistantTool = {
  name: 'echo',
  description: 'Echo',
  parameters: { type: 'object', properties: { say: { type: 'string' } } },
  describe: (a) => `Echoing ${a.say}`,
  run: async (a) => `echo: ${a.say}`,
};
const failingTool: AssistantTool = { ...echoTool, name: 'fail', describe: () => 'Failing', run: async () => Promise.reject(new Error('no such entity')) };

const noApi: ApiGet = async () => ({ status: 500, body: {} });

async function run(brain: Brain, tools: AssistantTool[] = [echoTool, failingTool], maxRounds?: number) {
  const events: AssistantEvent[] = [];
  await runAssistant({
    brain,
    tools,
    ctx: toolContext(noApi),
    system: 'rules',
    messages: [{ role: 'user', content: 'hello' }],
    emit: (e) => events.push(e),
    signal: new AbortController().signal,
    maxRounds,
  });
  return events;
}

describe('the assistant conversation', () => {
  it('runs the actions the brain asks for, gives it the results, and streams the answer', async () => {
    const brain = scriptedBrain([
      { text: '', toolCalls: [{ name: 'echo', arguments: { say: 'hi' } }] },
      { text: 'All done.', toolCalls: [] },
    ]);
    const events = await run(brain);
    expect(events).toEqual([{ type: 'step', text: 'Echoing hi' }, { type: 'text', text: 'All done.' }, { type: 'done' }]);
    // Second turn: the brain saw its own request and the result
    const second = brain.seen[1];
    expect(second[0]).toEqual({ role: 'system', content: 'rules' });
    expect(second.at(-2)).toMatchObject({ role: 'assistant', toolCalls: [{ name: 'echo' }] });
    expect(second.at(-1)).toEqual({ role: 'tool', name: 'echo', content: 'echo: hi', callId: undefined });
  });

  it('tells the brain when an action fails or does not exist, instead of stopping', async () => {
    const brain = scriptedBrain([
      { text: '', toolCalls: [{ name: 'fail', arguments: {} }, { name: 'delete_everything', arguments: {} }] },
      { text: 'Sorry.', toolCalls: [] },
    ]);
    await run(brain);
    const results = brain.seen[1].filter((m) => m.role === 'tool').map((m) => m.content);
    expect(results[0]).toBe("That didn't work: no such entity");
    expect(results[1]).toMatch(/^There is no action "delete_everything"/);
  });

  it('makes the brain answer after the last round of actions (no endless loops)', async () => {
    const loop = { text: '', toolCalls: [{ name: 'echo', arguments: { say: 'again' } }] };
    const brain = scriptedBrain([loop, loop, { text: 'Here is what I found.', toolCalls: [] }]);
    const events = await run(brain, undefined, 2);
    expect(events.filter((e) => e.type === 'step')).toHaveLength(2);
    // The last turn offers no actions and says to answer now
    expect(brain.toolsOffered[2]).toEqual([]);
    expect(brain.seen[2].at(-1)).toMatchObject({ role: 'system', content: expect.stringMatching(/Answer now/) });
    expect(events.at(-1)).toEqual({ type: 'done' });
  });

  it('shows the brain problem to the person', async () => {
    const events = await run(scriptedBrain([new BrainError('Claude refused the API key.')]));
    expect(events).toEqual([{ type: 'error', message: 'Claude refused the API key.' }]);
  });

  it("gives this question's situation right after it, passes the brain's own reply back, and reports what each turn cost", async () => {
    const brain = scriptedBrain([
      { text: '', toolCalls: [{ id: 'call_1', name: 'echo', arguments: { say: 'x' } }], raw: [{ type: 'thinking' }, { type: 'tool_use', id: 'call_1' }], usage: { inputTokens: 100, outputTokens: 10, costUsd: 0.01 } },
      { text: 'Done.', toolCalls: [], usage: { inputTokens: 200, outputTokens: 20, costUsd: 0.02 } },
    ]);
    const used: number[] = [];
    await runAssistant({
      brain,
      tools: [echoTool],
      ctx: toolContext(noApi),
      system: 'rules',
      situation: 'Today is 2026-11-29.',
      messages: [{ role: 'user', content: 'Earlier question' }, { role: 'assistant', content: 'Earlier answer' }, { role: 'user', content: 'New question' }],
      emit: () => {},
      onUsage: (u) => used.push(u.costUsd),
      signal: new AbortController().signal,
    });
    // Nothing earlier changes between turns: the situation follows the new question, the reply is appended
    expect(brain.seen[0].map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user', 'system']);
    expect(brain.seen[0][4]).toEqual({ role: 'system', content: 'Today is 2026-11-29.' });
    expect(brain.seen[1].slice(0, 5)).toEqual(brain.seen[0]);
    expect(brain.seen[1][5]).toMatchObject({ role: 'assistant', raw: [{ type: 'thinking' }, { type: 'tool_use', id: 'call_1' }] });
    expect(brain.seen[1][6]).toEqual({ role: 'tool', name: 'echo', callId: 'call_1', content: 'echo: x' });
    expect(used).toEqual([0.01, 0.02]);
  });

  it('tries once more, compactly, when a reply runs out of room half-way through an action, and counts what it cost', async () => {
    const cut: BrainReply = { text: '', toolCalls: [], cutOff: true, usage: { inputTokens: 50_000, outputTokens: 32_000, costUsd: 0.84 } };
    const brain = scriptedBrain([
      { text: '', toolCalls: [{ id: 'call_1', name: 'echo', arguments: { say: 'x' } }], raw: ['r1'], usage: { inputTokens: 100, outputTokens: 10, costUsd: 0.01 } },
      cut,
      { text: 'Proposed.', toolCalls: [], usage: { inputTokens: 100, outputTokens: 5000, costUsd: 0.1 } },
    ]);
    const used: number[] = [];
    const events: AssistantEvent[] = [];
    await runAssistant({ brain, tools: [echoTool], ctx: toolContext(noApi), system: 'rules', messages: [{ role: 'user', content: 'Draw it' }], emit: (e) => events.push(e), onUsage: (u) => used.push(u.costUsd), signal: new AbortController().signal });
    expect(used).toEqual([0.01, 0.84, 0.1]);
    expect(events).toContainEqual({ type: 'step', text: expect.stringMatching(/more compactly/) });
    expect(events.at(-1)).toEqual({ type: 'done' });
    // The cut-off reply isn't kept; the next turn is the earlier one plus a note
    expect(brain.seen[2].slice(0, -1)).toEqual(brain.seen[1]);
    expect(brain.seen[2].at(-1)).toEqual({ role: 'system', content: expect.stringMatching(/cut off.*symbol placed several times/s) });
  });

  it('adds the note to a note that is already last, and stops if the reply runs out of room again', async () => {
    const cut: BrainReply = { text: '', toolCalls: [], cutOff: true, usage: { inputTokens: 1, outputTokens: 32_000, costUsd: 0.64 } };
    const brain = scriptedBrain([cut, { ...cut }]);
    const used: number[] = [];
    const events: AssistantEvent[] = [];
    await runAssistant({ brain, tools: [echoTool], ctx: toolContext(noApi), system: 'rules', situation: 'Today is 2026-11-29.', messages: [{ role: 'user', content: 'Draw it' }], emit: (e) => events.push(e), onUsage: (u) => used.push(u.costUsd), signal: new AbortController().signal });
    expect(brain.seen[1].map((m) => m.role)).toEqual(['system', 'user', 'system']);
    expect(brain.seen[1][2].content).toMatch(/^Today is 2026-11-29\.\n\nYour last reply was cut off/);
    expect(events.at(-1)).toEqual({ type: 'error', message: expect.stringMatching(/too big to write in one go.*in parts/) });
    expect(used).toEqual([0.64, 0.64]);
  });

  it('counts what a declined reply cost', async () => {
    const used: number[] = [];
    await runAssistant({
      brain: scriptedBrain([new BrainError('Claude declined to answer this.', { inputTokens: 10, outputTokens: 5, costUsd: 0.03 })]),
      tools: [],
      ctx: toolContext(noApi),
      system: 'rules',
      messages: [{ role: 'user', content: 'Q' }],
      emit: () => {},
      onUsage: (u) => used.push(u.costUsd),
      signal: new AbortController().signal,
    });
    expect(used).toEqual([0.03]);
  });
});

describe('the assistant actions', () => {
  const entities = [
    {
      id: 'ent_1',
      name: 'order',
      label: 'Order',
      physicalTableName: 't_order',
      version: 1,
      columns: [
        { id: 'f_id', name: 'id', label: 'ID', physicalColumnName: 'id', type: 'text', required: true, unique: true, isPrimary: true, position: 0, isForeignKey: false, config: {} },
        { id: 'f_qty', name: 'quantity', label: 'Quantity', physicalColumnName: 'c1', type: 'number', required: true, unique: false, isPrimary: false, position: 1, isForeignKey: false, config: {} },
        { id: 'f_st', name: 'status', label: 'Status', physicalColumnName: 'c2', type: 'select', required: false, unique: false, isPrimary: false, position: 2, isForeignKey: false, config: { options: [{ label: 'Open', value: 'open' }, { label: 'Done', value: 'done' }] } },
        { id: 'f_tot', name: 'total', label: 'Total', physicalColumnName: 'c3', type: 'number', required: false, unique: false, isPrimary: false, position: 3, isForeignKey: false, config: { formula: 'quantity * 2' } },
      ],
    },
  ];

  function api() {
    const requests: Array<{ path: string; query?: Record<string, string> }> = [];
    const get: ApiGet = async (path, query) => {
      requests.push({ path, query });
      if (path === '/schema/entities') return { status: 200, body: entities };
      if (path.endsWith('/aggregate')) {
        return { status: 200, body: query?.groupBy ? { op: 'count', field: 'count', groups: [{ key: 'open', value: 3 }] } : { op: 'count', field: 'count', value: 1200 } };
      }
      if (path.endsWith('/permissions')) return { status: 403, body: { message: 'Builder role or higher required' } };
      return { status: 404, body: {} };
    };
    return { get, requests };
  }
  const tool = (name: string) => ASSISTANT_TOOLS.find((t) => t.name === name)!;

  it('lists entities briefly, and one entity with its labels, formulas, options and links; never storage details', async () => {
    const { get } = api();
    const ctx = toolContext(get);
    expect(await tool('list_entities').run({}, ctx)).toBe('order (1,200 records): quantity (number), status (select), total (number)');
    const detail = await tool('list_entities').run({ entity: 'Order' }, ctx);
    expect(detail).toBe('order "Order": quantity "Quantity" (number, required); status "Status" (select, options: Open | Done); total "Total" (number, calculated: quantity * 2)');
    expect(detail).not.toMatch(/t_order|c1/);
  });

  it('counts through the API with filters and grouping, finding the entity by its label', async () => {
    const { get, requests } = api();
    const ctx = toolContext(get);
    const text = await tool('summarize_records').run({ entity: 'Order', op: 'count', groupBy: 'status', filters: [{ field: 'quantity', op: 'gte', value: 2 }] }, ctx);
    expect(requests.at(-1)).toEqual({ path: '/entities/ent_1/aggregate', query: { op: 'count', groupBy: 'status', 'filter[quantity][gte]': '2' } });
    expect(text).toBe('Number of records in order where quantity ≥ 2, by status:\n- open: 3\nAll groups together: 3.');
    // Entities are read once per question
    await tool('summarize_records').run({ entity: 'order', op: 'count' }, ctx);
    expect(requests.filter((r) => r.path === '/schema/entities')).toHaveLength(1);
  });

  it('gives readable errors for unknown entities and refused requests', async () => {
    const ctx = toolContext(api().get);
    await expect(tool('summarize_records').run({ entity: 'invoices', op: 'count' }, ctx)).rejects.toThrow('No entity "invoices". Entities: order.');
    // Singular or plural, either way
    await expect(tool('summarize_records').run({ entity: 'orders', op: 'count' }, ctx)).resolves.toMatch(/^Number of records in order/);
    await expect(tool('get_permissions').run({ entity: 'order' }, ctx)).rejects.toThrow(/Not allowed for this person/);
  });

  it('reports totals as plain sentences, adding up the groups itself', () => {
    expect(summaryText('order', 'count', { op: 'count' }, { value: 1000 })).toBe('Number of records in order: 1,000.');
    expect(
      summaryText('order', 'count', { op: 'count', groupBy: 'status', 'filter[quantity][gte]': '2' }, {
        groups: [{ key: 'cancelled', value: 116 }, { key: 'fulfilled', value: 853 }, { key: null, value: 31 }],
      })
    ).toBe('Number of records in order where quantity ≥ 2, by status:\n- cancelled: 116\n- fulfilled: 853\n- (empty): 31\nAll groups together: 1,000.');
    // Averages are not added up; cut-off group lists say so
    expect(summaryText('order', 'avg', { op: 'avg', field: 'amount', groupBy: 'region' }, { groups: [{ key: 'north', value: 12.345678 }], groupsTruncated: true })).toBe(
      'Average of amount in order, by region:\n- north: 12.346\n(Only the first 1 groups are shown.)'
    );
  });

  it('hands the brain the manual for how-to questions, but not for data questions', () => {
    expect(topicsFor('How do I add a calculated field?')).toEqual(['calculated-fields', 'entities']);
    expect(topicsFor('How can I email a report every Monday?')).toEqual(['report-schedules', 'export-templates']);
    expect(topicsFor('How many orders are open?')).toEqual([]);
    expect(topicsFor('Show me the orders')).toEqual([]);
    expect(manualFor('How do I add a calculated field?')).toMatch(/^From the app's manual[\s\S]*\[calculated-fields\][\s\S]*Functions: /);
    expect(manualFor('How many orders?')).toBe('');
  });

  it('turns filter lists into API parameters (lists for "in", at most 10)', () => {
    expect(filterQuery([{ field: 'status', op: 'in', value: ['open', 'done'] }, { field: 'note', op: 'isNull', value: true }, { op: 'eq' }])).toEqual({
      'filter[status][in]': 'open,done',
      'filter[note][isNull]': 'true',
    });
    expect(Object.keys(filterQuery(Array.from({ length: 15 }, (_, i) => ({ field: `f${i}`, op: 'eq', value: i }))))).toHaveLength(10);
    expect(filterQuery('nonsense')).toEqual({});
  });

  it('shrinks big answers before the brain reads them', () => {
    const text = compactJson({ physicalTableName: 'x', rows: Array.from({ length: 40 }, (_, i) => i), note: 'a'.repeat(500), empty: [] });
    const parsed = JSON.parse(text);
    expect(parsed.physicalTableName).toBeUndefined();
    expect(parsed.empty).toBeUndefined();
    expect(parsed.rows).toHaveLength(26);
    expect(parsed.rows.at(-1)).toBe('…and 15 more');
    expect(parsed.note).toHaveLength(301);
    expect(compactJson({ s: 'x'.repeat(100) }, 20)).toMatch(/cut short/);
  });

  it('tells the brain which screen and item is open, so "this template" can be found', () => {
    expect(describeScreen('/studio/export-templates/et_ab12/designer?tab=1')).toBe(
      'the export template designer, editing the export template with id et_ab12 (pass that id as "template" to look at it)'
    );
    expect(describeScreen('/studio/pages/pg_1')).toMatch(/^the page builder, editing the page with id pg_1/);
    expect(describeScreen('/studio/report-schedules')).toBe('Studio > Export Templates > Report emails');
    expect(describeScreen('/studio/live/connections/lc_1')).toBe('Studio > Live');
    expect(describeScreen('/orders')).toBe('the app page at /orders');
    expect(describeScreen(undefined)).toBeUndefined();
  });

  it('finds a template by its id as well as its name', async () => {
    const get: ApiGet = async (path) => {
      if (path === '/schema/entities') return { status: 200, body: [] };
      if (path === '/export-templates') return { status: 200, body: [{ id: 'et_ab12', name: 'Weekly summary' }, { id: 'et_cd34', name: 'Register' }] };
      if (path === '/export-templates/et_ab12') return { status: 200, body: { id: 'et_ab12', name: 'Weekly summary', format: 'xlsx' } };
      return { status: 404, body: {} };
    };
    const tool = ASSISTANT_TOOLS.find((t) => t.name === 'list_export_templates')!;
    expect(JSON.parse(await tool.run({ template: 'et_ab12' }, toolContext(get)))).toMatchObject({ name: 'Weekly summary' });
    expect(JSON.parse(await tool.run({ template: 'weekly' }, toolContext(get)))).toMatchObject({ name: 'Weekly summary' });
  });

  it('has a manual topic for every part of Studio, with lists taken from the code', () => {
    expect(MANUAL_TOPIC_NAMES).toEqual(['overview', 'entities', 'calculated-fields', 'pages', 'export-templates', 'report-schedules', 'live', 'visuals', 'permissions']);
    expect(readManual('entities')).toMatch(/Field types: text, number, boolean, date, select, reference/);
    expect(readManual('calculated-fields')).toMatch(/Functions: .*countTrue.*range.*round/);
    expect(readManual('live')).toMatch(/Kinds: websocket, mqtt, opcua, modbus, http-push, http-poll, simulator/);
    expect(readManual('nope')).toMatch(/^No topic "nope". Topics: overview/);
  });
});
