/**
 * Claude (Anthropic) as the assistant's brain, on the customer's own Claude account (the API key
 * from Platform setup). Each turn streams, so the answer shows while it is written.
 *
 * - Claude Opus 5.5 always thinks before answering; "effort" sets how much.
 * - Its reply goes back unchanged on the next turn of the same question (`raw`): the API checks
 *   that the thinking inside it is passed back as it came.
 * - If Claude's safety filter declines an ordinary question by mistake, the API answers with
 *   another Claude model instead (server-side fallbacks).
 */
import Anthropic from '@anthropic-ai/sdk';
import { BrainError, type Brain, type BrainMessage, type BrainReply, type BrainTool, type BrainToolCall } from './brain.js';
import { usageCost } from './claude-pricing.js';
import { linkUrls, userContent, withoutLinks } from './claude-attachments.js';

export const CLAUDE_MODEL = 'claude-opus-5-5';
export const CLAUDE_MODEL_LABEL = 'Claude Opus 5.5';

type MessageParam = Anthropic.Beta.BetaMessageParam;
type ContentBlock = Anthropic.Beta.BetaContentBlock;
type ToolResult = Anthropic.Beta.BetaToolResultBlockParam;

/** The part of the SDK client the brain uses (tests pass a stand-in) */
export interface ClaudeClient {
  beta: { messages: { stream: Anthropic['beta']['messages']['stream'] } };
  models: { retrieve: Anthropic['models']['retrieve'] };
}

/** Conversation → Claude's request: the first system message is the system prompt, later ones stay in place */
export function toClaudeMessages(messages: BrainMessage[]): { system?: string; messages: MessageParam[] } {
  const [first, ...rest] = messages;
  const system = first?.role === 'system' ? first.content : undefined;
  const out: MessageParam[] = [];
  for (const m of system === undefined ? messages : rest) {
    if (m.role === 'system') out.push({ role: 'system', content: m.content });
    else if (m.role === 'user') out.push({ role: 'user', content: userContent(m.content, m.attachments) });
    else if (m.role === 'assistant') {
      const content = (m.raw as Anthropic.Beta.BetaContentBlockParam[] | undefined) ?? (m.content ? [{ type: 'text' as const, text: m.content }] : null);
      if (content) out.push({ role: 'assistant', content });
    } else if (m.role === 'tool') {
      // Every result for one reply goes back together, in one user message; pictures go inside it
      const content: ToolResult['content'] = m.images?.length
        ? [{ type: 'text', text: m.content }, ...m.images.map((i) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.mediaType, data: i.data } }))]
        : m.content;
      const result: ToolResult = { type: 'tool_result', tool_use_id: m.callId ?? '', content };
      const last = out.at(-1);
      if (last?.role === 'user' && Array.isArray(last.content) && last.content.every((b) => b.type === 'tool_result')) last.content.push(result);
      else out.push({ role: 'user', content: [result] });
    }
  }
  return { system, messages: out };
}

/**
 * The reply as it may be sent back. After a fallback in the middle of a reply, the thinking and
 * action blocks before the last switch point are left out (the API's rule); the switch-point
 * block itself stays where it was.
 */
export function replayable(content: ContentBlock[]): ContentBlock[] {
  const switchAt = content.map((b) => b.type).lastIndexOf('fallback');
  if (switchAt < 0) return content;
  return content.filter((b, i) => i >= switchAt || b.type === 'text' || b.type === 'fallback');
}

/** The actions Claude asked for (only those after a fallback switch point, if any) */
function toolCallsOf(content: ContentBlock[]): BrainToolCall[] {
  const switchAt = content.map((b) => b.type).lastIndexOf('fallback');
  return content
    .slice(switchAt + 1)
    .filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
    .map((b) => ({ id: b.id, name: b.name, arguments: b.input && typeof b.input === 'object' ? (b.input as Record<string, unknown>) : {} }));
}

const SETTINGS = 'A platform admin can check it under Studio → Platform → Studio assistant.';
/** How Claude says a linked file couldn't be fetched */
const LINK_TROUBLE = /url|download|fetch|retriev|could not (?:load|process)|unable to/i;

/** The readable part of an API error ({"error": {"message": …}} in the body), else the SDK's message */
function apiMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: unknown } } | undefined;
  return typeof body?.error?.message === 'string' ? body.error.message : err.message;
}

/** An SDK error as a message people can act on */
export function claudeProblem(err: unknown): BrainError {
  if (err instanceof Anthropic.APIConnectionError) return new BrainError("Can't reach Claude. Check this server's internet connection.");
  if (err instanceof Anthropic.AuthenticationError) return new BrainError(`Claude refused the API key. ${SETTINGS}`);
  if (err instanceof Anthropic.PermissionDeniedError) return new BrainError(`This Claude API key may not use ${CLAUDE_MODEL_LABEL}. ${SETTINGS}`);
  if (err instanceof Anthropic.PaymentRequiredError) return new BrainError(`The Claude account has no credit left. ${SETTINGS}`);
  if (err instanceof Anthropic.RateLimitError) return new BrainError('Claude is getting too many questions from this account right now. Try again in a minute.');
  if (err instanceof Anthropic.BadRequestError) return new BrainError(`Claude couldn't answer: ${apiMessage(err)}`);
  if (err instanceof Anthropic.InternalServerError) return new BrainError('Claude is overloaded or having a problem right now. Try again in a minute.');
  if (err instanceof Anthropic.APIError) return new BrainError(`Claude returned an error${err.status ? ` (${err.status})` : ''}. Try again in a minute.`);
  return new BrainError('The connection to Claude dropped. Please try again.');
}

export class ClaudeBrain implements Brain {
  readonly model = CLAUDE_MODEL_LABEL;
  private checked: { at: number; problem: string | null } | null = null;
  /** Picture/PDF links Claude couldn't open, so later rounds skip them at once */
  private readonly badLinks = new Set<string>();

  constructor(private readonly client: ClaudeClient) {}

  static withKey(apiKey: string): ClaudeBrain {
    return new ClaudeBrain(new Anthropic({ apiKey, maxRetries: 2 }));
  }

  async reply(messages: BrainMessage[], tools: BrainTool[], onText: (text: string) => void, signal: AbortSignal): Promise<BrainReply> {
    const { system, messages: asked } = toClaudeMessages(messages);
    // Links that failed before (in an earlier round of this question) aren't tried again
    let history = withoutLinks(asked, this.badLinks);
    for (let attempt = 0; ; attempt++) {
      const stream = this.client.beta.messages.stream(
        {
          model: CLAUDE_MODEL,
          max_tokens: 32_000,
          ...(system ? { system } : {}),
          messages: history,
          tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters, eager_input_streaming: true })),
          // Answering questions about the workspace: thorough enough, without long deliberation
          output_config: { effort: 'medium' },
          // The rules and actions are the same on every turn: read them from the cache after the first
          cache_control: { type: 'ephemeral' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        },
        { signal }
      );
      stream.on('text', (delta) => onText(delta));
      try {
        return this.read(await stream.finalMessage());
      } catch (err) {
        if (signal.aborted || err instanceof BrainError) throw err;
        history = this.retryWith(err, history, attempt);
      }
    }
  }

  /** The conversation to try again with after `err`, or the error as a message people can act on */
  private retryWith(err: unknown, history: MessageParam[], attempt: number): MessageParam[] {
    // A picture or PDF link Anthropic couldn't open: answer anyway, saying so
    const links = linkUrls(history);
    if (err instanceof Anthropic.BadRequestError && links.length && LINK_TROUBLE.test(apiMessage(err))) {
      if (this.badLinks.size > 500) this.badLinks.clear();
      for (const url of links) this.badLinks.add(url);
      return withoutLinks(history, this.badLinks);
    }
    // An action's input that couldn't be read, or a dropped connection: ask again (twice at most)
    if (err instanceof Anthropic.APIError || attempt >= 2) throw claudeProblem(err);
    return history;
  }

  private read(message: Anthropic.Beta.BetaMessage): BrainReply {
    // Every reply is paid for, also one that can't be used
    const usage = usageCost(message.usage, CLAUDE_MODEL);
    if (message.stop_reason === 'refusal') throw new BrainError('Claude declined to answer this. Try asking in a different way.', usage);
    const toolCalls = toolCallsOf(message.content);
    const text = message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    // An action cut off half-way may look complete: never run it
    if (message.stop_reason === 'max_tokens' && toolCalls.length) return { text, toolCalls: [], usage, cutOff: true };
    return { text, toolCalls, raw: replayable(message.content), usage };
  }

  /** Whether the key works (checked against Claude at most every 10 minutes); null when fine */
  async problem(now = Date.now()): Promise<string | null> {
    if (this.checked && now - this.checked.at < 10 * 60_000) return this.checked.problem;
    let problem: string | null = null;
    try {
      await this.client.models.retrieve(CLAUDE_MODEL, {}, { timeout: 5000, maxRetries: 0 });
    } catch (err) {
      problem = claudeProblem(err).message;
    }
    this.checked = { at: now, problem };
    return problem;
  }
}
