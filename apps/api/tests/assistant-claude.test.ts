import { describe, it, expect } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { ClaudeBrain, claudeProblem, replayable, toClaudeMessages, CLAUDE_MODEL, type ClaudeClient } from '../src/assistant/claude-brain.js';
import { usageCost } from '../src/assistant/claude-pricing.js';
import { AssistantLimits } from '../src/assistant/assistant-limits.js';
import { BrainError, type BrainMessage, type BrainTool } from '../src/assistant/brain.js';

/** A stand-in for the SDK client: each stream plays back one message (or fails), and requests are kept */
function fakeClient(script: Array<{ message?: Partial<Anthropic.Beta.BetaMessage>; text?: string[]; fail?: unknown }>, modelCheck?: unknown) {
  const requests: any[] = [];
  const client = {
    beta: {
      messages: {
        stream: (params: any) => {
          requests.push(params);
          const step = script.shift() ?? { message: { content: [], stop_reason: 'end_turn' } };
          const listeners: Array<(t: string) => void> = [];
          return {
            on(event: string, listener: (t: string) => void) {
              if (event === 'text') listeners.push(listener);
              return this;
            },
            async finalMessage() {
              for (const t of step.text ?? []) listeners.forEach((l) => l(t));
              if (step.fail) throw step.fail;
              return { usage: { input_tokens: 0, output_tokens: 0 }, ...step.message };
            },
          };
        },
      },
    },
    models: {
      retrieve: async () => {
        if (modelCheck) throw modelCheck;
        return { id: CLAUDE_MODEL };
      },
    },
  };
  return { client: client as unknown as ClaudeClient, requests };
}

const tools: BrainTool[] = [{ name: 'list_entities', description: 'List', parameters: { type: 'object', properties: {} } }];
const signal = new AbortController().signal;
const headers = new Headers();

describe('the Claude brain', () => {
  it('sends Claude Opus 5.5 the rules as the system prompt, with caching, effort and fallbacks, and streams the text', async () => {
    const { client, requests } = fakeClient([
      {
        text: ['You have ', '7 entities.'],
        message: {
          content: [{ type: 'thinking', thinking: '', signature: 's' } as any, { type: 'text', text: 'You have 7 entities.', citations: null } as any],
          stop_reason: 'end_turn',
          usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 } as any,
        },
      },
    ]);
    const pieces: string[] = [];
    const reply = await new ClaudeBrain(client).reply(
      [{ role: 'system', content: 'rules' }, { role: 'user', content: 'How many entities?' }, { role: 'system', content: 'Today is 2026-11-29.' }],
      tools,
      (t) => pieces.push(t),
      signal
    );
    expect(pieces).toEqual(['You have ', '7 entities.']);
    expect(reply.text).toBe('You have 7 entities.');
    expect(reply.toolCalls).toEqual([]);
    // $4 per million in, $20 out, $0.20 for cached reads
    expect(reply.usage).toEqual({ inputTokens: 3000, outputTokens: 100, costUsd: 0.004 + 0.002 + 0.0004 });
    const sent = requests[0];
    expect(sent).toMatchObject({
      model: 'claude-opus-5-5',
      system: 'rules',
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    expect(sent.thinking).toBeUndefined(); // always on for this model; setting it off is refused
    expect(sent.messages).toEqual([{ role: 'user', content: 'How many entities?' }, { role: 'system', content: 'Today is 2026-11-29.' }]);
    expect(sent.tools).toEqual([{ name: 'list_entities', description: 'List', input_schema: { type: 'object', properties: {} }, eager_input_streaming: true }]);
  });

  it('returns the actions asked for and its reply as it came, to be sent back unchanged with the results', async () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'tool_use', id: 'toolu_1', name: 'list_entities', input: {} },
      { type: 'tool_use', id: 'toolu_2', name: 'summarize_records', input: { entity: 'order', op: 'count' } },
    ] as any[];
    const { client, requests } = fakeClient([{ message: { content, stop_reason: 'tool_use' } }, { message: { content: [{ type: 'text', text: 'Done' } as any], stop_reason: 'end_turn' } }]);
    const brain = new ClaudeBrain(client);
    const first = await brain.reply([{ role: 'system', content: 'rules' }, { role: 'user', content: 'Q' }], tools, () => {}, signal);
    expect(first.toolCalls).toEqual([
      { id: 'toolu_1', name: 'list_entities', arguments: {} },
      { id: 'toolu_2', name: 'summarize_records', arguments: { entity: 'order', op: 'count' } },
    ]);
    expect(first.raw).toEqual(content);

    const history: BrainMessage[] = [
      { role: 'system', content: 'rules' },
      { role: 'user', content: 'Q' },
      { role: 'assistant', content: '', toolCalls: first.toolCalls, raw: first.raw },
      { role: 'tool', name: 'list_entities', callId: 'toolu_1', content: 'order (3 records)' },
      { role: 'tool', name: 'summarize_records', callId: 'toolu_2', content: 'Number of records in order: 3.' },
    ];
    await brain.reply(history, tools, () => {}, signal);
    expect(requests[1].messages).toEqual([
      { role: 'user', content: 'Q' },
      { role: 'assistant', content },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_1', content: 'order (3 records)' },
          { type: 'tool_result', tool_use_id: 'toolu_2', content: 'Number of records in order: 3.' },
        ],
      },
    ]);
  });

  it('sends earlier answers as plain text, and leaves out empty ones', () => {
    expect(
      toClaudeMessages([
        { role: 'system', content: 'rules' },
        { role: 'user', content: 'A' },
        { role: 'assistant', content: 'Answer A' },
        { role: 'assistant', content: '' },
        { role: 'user', content: 'B' },
      ])
    ).toEqual({
      system: 'rules',
      messages: [{ role: 'user', content: 'A' }, { role: 'assistant', content: [{ type: 'text', text: 'Answer A' }] }, { role: 'user', content: 'B' }],
    });
  });

  it('after a fallback mid-reply, sends back only text from before the switch point, and runs only the actions after it', async () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 'a' },
      { type: 'text', text: 'Partial ' },
      { type: 'tool_use', id: 'toolu_old', name: 'list_entities', input: {} },
      { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
      { type: 'thinking', thinking: '', signature: 'b' },
      { type: 'tool_use', id: 'toolu_new', name: 'list_entities', input: {} },
    ] as any[];
    expect(replayable(content).map((b) => b.type)).toEqual(['text', 'fallback', 'thinking', 'tool_use']);
    const { client } = fakeClient([{ message: { content, stop_reason: 'tool_use' } }]);
    const reply = await new ClaudeBrain(client).reply([{ role: 'user', content: 'Q' }], tools, () => {}, signal);
    expect(reply.toolCalls.map((c) => c.id)).toEqual(['toolu_new']);
  });

  it('never gives an action cut off half-way, says so when Claude declines, and counts what both cost', async () => {
    const usage = { input_tokens: 50_000, output_tokens: 32_000 } as any;
    const cut = fakeClient([
      { message: { content: [{ type: 'text', text: 'Building it.' } as any, { type: 'tool_use', id: 't', name: 'list_entities', input: { partial: true } } as any], stop_reason: 'max_tokens', usage } },
    ]);
    const reply = await new ClaudeBrain(cut.client).reply([{ role: 'user', content: 'Q' }], tools, () => {}, signal);
    expect(reply).toMatchObject({ text: 'Building it.', toolCalls: [], cutOff: true, usage: { outputTokens: 32_000, costUsd: expect.closeTo(0.84, 5) } });
    expect(reply.raw).toBeUndefined();

    const declined = fakeClient([{ message: { content: [], stop_reason: 'refusal', usage } }]);
    const err = await new ClaudeBrain(declined.client).reply([{ role: 'user', content: 'Q' }], tools, () => {}, signal).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BrainError);
    expect((err as BrainError).message).toMatch(/declined/);
    expect((err as BrainError).usage?.outputTokens).toBe(32_000);
  });

  it('asks again after a dropped connection (twice at most), but not after an API error', async () => {
    const dropped = fakeClient([{ fail: new Error('socket hang up') }, { message: { content: [{ type: 'text', text: 'OK' } as any], stop_reason: 'end_turn' } }]);
    expect((await new ClaudeBrain(dropped.client).reply([{ role: 'user', content: 'Q' }], tools, () => {}, signal)).text).toBe('OK');
    expect(dropped.requests).toHaveLength(2);

    const refused = fakeClient([{ fail: new Anthropic.AuthenticationError(401, { error: { type: 'authentication_error' } }, 'invalid x-api-key', headers) }]);
    await expect(new ClaudeBrain(refused.client).reply([{ role: 'user', content: 'Q' }], tools, () => {}, signal)).rejects.toThrow(/Claude refused the API key/);
    expect(refused.requests).toHaveLength(1);
  });

  it('turns API errors into messages people can act on', () => {
    expect(claudeProblem(new Anthropic.APIConnectionError({ message: 'offline' })).message).toMatch(/internet connection/);
    expect(claudeProblem(new Anthropic.RateLimitError(429, {}, 'slow down', headers)).message).toMatch(/Try again in a minute/);
    expect(claudeProblem(new Anthropic.PaymentRequiredError(402, {}, 'no credit', headers)).message).toMatch(/no credit left/);
    const body = { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } };
    expect(claudeProblem(new Anthropic.BadRequestError(400, body, undefined, headers)).message).toBe("Claude couldn't answer: Your credit balance is too low");
  });

  it('checks the key against Claude, and remembers the result for 10 minutes', async () => {
    const bad = new ClaudeBrain(fakeClient([], new Anthropic.AuthenticationError(401, {}, 'invalid', headers)).client);
    expect(await bad.problem(0)).toMatch(/Claude refused the API key/);
    const good = new ClaudeBrain(fakeClient([]).client);
    expect(await good.problem(0)).toBeNull();
  });
});

describe('the assistant budget and limits', () => {
  it('prices each attempt by its model, fallbacks included', () => {
    expect(usageCost({ input_tokens: 1_000_000, output_tokens: 0 }, CLAUDE_MODEL).costUsd).toBe(4);
    const withFallback = usageCost(
      {
        input_tokens: 10,
        output_tokens: 10,
        iterations: [
          { model: 'claude-opus-5-5', input_tokens: 1_000_000, output_tokens: 0 },
          { model: 'claude-opus-5', input_tokens: 0, output_tokens: 1_000_000 },
        ],
      },
      CLAUDE_MODEL
    );
    expect(withFallback).toEqual({ inputTokens: 1_000_000, outputTokens: 1_000_000, costUsd: 4 + 25 });
  });

  it('lets each person ask one question at a time, and a limited number an hour', () => {
    const limits = new AssistantLimits(2);
    const first = limits.start('u1', 0);
    expect(first.ok).toBe(true);
    expect(limits.start('u1', 1)).toEqual({ ok: false, message: expect.stringMatching(/previous question is still being answered/) });
    expect(limits.start('u2', 1).ok).toBe(true); // others aren't held up
    if (first.ok) first.done();
    const second = limits.start('u1', 2);
    if (second.ok) second.done();
    expect(limits.start('u1', 3)).toEqual({ ok: false, message: expect.stringMatching(/2 questions in the last hour.*60 minutes/) });
    expect(limits.start('u1', 60 * 60 * 1000 + 1).ok).toBe(true);
  });
});
