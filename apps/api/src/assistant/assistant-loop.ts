/**
 * One question to the assistant: the brain reads the conversation, asks for actions, reads their
 * results, and writes the answer. The answer streams out as it is written; every action shows as
 * a progress line. A limit on rounds keeps a confused brain from looping forever.
 *
 * The conversation only ever grows within a question (nothing earlier is changed or removed):
 * Claude checks that, and it keeps its prompt cache valid.
 */
import type { AssistantEvent, AssistantMessage } from '@config-platform/schema';
import { BrainError, type Brain, type BrainAttachment, type BrainImage, type BrainMessage, type BrainToolCall, type BrainUsage } from './brain.js';
import type { AssistantTool, ToolContext } from './assistant-tools.js';

export interface AssistantRun {
  brain: Brain;
  tools: AssistantTool[];
  ctx: ToolContext;
  /** The standing instructions (unchanging, so they can be cached) */
  system: string;
  /** Facts for this question (date, screen, manual pages), given right after it */
  situation?: string;
  /** The conversation; questions may come with files or pictures */
  messages: Array<Pick<AssistantMessage, 'role' | 'content'> & { attachments?: BrainAttachment[] }>;
  emit(event: AssistantEvent): void;
  /** What each turn used, for the workspace's budget */
  onUsage?(usage: BrainUsage): void;
  signal: AbortSignal;
  /** Most rounds of actions before it must answer (default 8) */
  maxRounds?: number;
  /**
   * Asked before every round after the first: a reason to stop (the money for this question or
   * this month is used up), or null to go on. The reason is shown to the person.
   */
  mayContinue?(): Promise<string | null>;
}

/** Longest result passed back to the brain from one action, unless the action says otherwise */
const MAX_RESULT_CHARS = 8000;

/** Told to the brain when its reply ran out of room half-way through an action */
const CUT_OFF_NOTE =
  'Your last reply was cut off: it reached the most one reply may write (thinking included) before its action was complete, so nothing was done. ' +
  'Do it again much more compactly: reuse parts instead of repeating them (for a visual, a symbol placed several times; runs of lines as one path), ' +
  'leave out small details, keep your thinking short, and where the work has separate parts, propose them one after another.';
const CUT_OFF_AGAIN =
  'This change is too big to write in one go, even written compactly. Ask for it in parts (for example one section first), or with less detail.';

/** Adds a note for the brain after the newest message; a note that is already last gets it added on */
function addNote(history: BrainMessage[], note: string): void {
  const newest = history.at(-1);
  if (newest?.role === 'system' && history.length > 1) newest.content += `\n\n${note}`;
  else history.push({ role: 'system', content: note });
}

/** Runs one action the brain asked for; failures become a message the brain can read */
async function runAction(call: BrainToolCall, run: AssistantRun): Promise<{ text: string; images?: BrainImage[] }> {
  const tool = run.tools.find((t) => t.name === call.name);
  if (!tool) return { text: `There is no action "${call.name}". Actions: ${run.tools.map((t) => t.name).join(', ')}.` };
  run.emit({ type: 'step', text: tool.describe(call.arguments) });
  try {
    const out = await tool.run(call.arguments, run.ctx);
    const { text, images } = typeof out === 'string' ? { text: out, images: undefined } : out;
    return { text: text.slice(0, tool.maxResultChars ?? MAX_RESULT_CHARS), ...(images?.length ? { images } : {}) };
  } catch (err) {
    return { text: `That didn't work: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * A reply ran out of room while writing an action. The first time, say so and let it try again
 * more compactly (the cut-off reply isn't kept, so the conversation still only grows); the second
 * time, stop.
 */
function retryCompactly(run: AssistantRun, history: BrainMessage[], cutOffBefore: boolean): void {
  if (cutOffBefore) throw new BrainError(CUT_OFF_AGAIN);
  run.emit({ type: 'step', text: 'That got too long to write in one go; writing it more compactly' });
  addNote(history, CUT_OFF_NOTE);
}

/** Runs the actions of one reply in order; their results join the conversation */
async function runActions(calls: BrainToolCall[], run: AssistantRun, history: BrainMessage[]): Promise<void> {
  for (const call of calls) {
    if (run.signal.aborted) return;
    const { text, images } = await runAction(call, run);
    history.push({ role: 'tool', name: call.name, callId: call.id, content: text, ...(images ? { images } : {}) });
  }
}

/** The conversation the brain starts from: its instructions, the chat so far, then this question's facts */
function startHistory(run: AssistantRun): BrainMessage[] {
  return [
    { role: 'system', content: run.system },
    ...run.messages.map((m): BrainMessage =>
      m.role === 'user' ? { role: 'user', content: m.content, ...(m.attachments?.length ? { attachments: m.attachments } : {}) } : { role: 'assistant', content: m.content }
    ),
    ...(run.situation ? [{ role: 'system' as const, content: run.situation }] : []),
  ];
}

async function converse(run: AssistantRun): Promise<void> {
  const { brain, tools, emit, signal } = run;
  const maxRounds = run.maxRounds ?? 8;
  const history = startHistory(run);
  const onText = (text: string) => emit({ type: 'text', text });
  let cutOff = false;

  for (let round = 0; round <= maxRounds; round++) {
    const stop = round > 0 ? await run.mayContinue?.() : null;
    if (stop) throw new BrainError(stop);
    const last = round === maxRounds;
    if (last) addNote(history, 'Answer now with what you found; no more actions.');
    const reply = await brain.reply(history, last ? [] : tools, onText, signal);
    if (reply.usage) run.onUsage?.(reply.usage);
    if (reply.cutOff) {
      retryCompactly(run, history, cutOff);
      cutOff = true;
      continue;
    }
    if (!reply.toolCalls.length || last) return;

    history.push({ role: 'assistant', content: reply.text, toolCalls: reply.toolCalls, raw: reply.raw });
    await runActions(reply.toolCalls, run, history);
  }
}

export async function runAssistant(run: AssistantRun): Promise<void> {
  try {
    await converse(run);
    if (!run.signal.aborted) run.emit({ type: 'done' });
  } catch (err) {
    if (err instanceof BrainError && err.usage) run.onUsage?.(err.usage);
    if (run.signal.aborted) return;
    run.emit({ type: 'error', message: err instanceof BrainError ? err.message : 'The assistant stopped because of an unexpected problem. Please try again.' });
    if (!(err instanceof BrainError)) throw err;
  }
}
