/**
 * Seeing a drawing: the assistant hands a visual to the person's browser (an event in the chat
 * stream), the browser draws it with the app's own drawing code, theme and live values, and posts
 * the picture back (preview-routes.ts). The assistant's server waits for it here.
 */
import crypto from 'node:crypto';
import type { AssistantEvent, AssistantPreviewRequest } from '@config-platform/schema';
import type { PreviewStore } from './preview-store.js';

export interface PreviewDeps {
  store: PreviewStore;
  tenantId: string;
  userId: string;
  emit(event: AssistantEvent): void;
  signal: AbortSignal;
  /** How long the browser has to send the picture (default 45 seconds) */
  waitMs?: number;
  /** How often the picture is looked for (default half a second) */
  pollMs?: number;
}

export interface PreviewPicture {
  /** PNG, base64 */
  image: string;
  /** e.g. "dark mode" */
  note?: string;
}

/** Draws a visual in the person's browser; throws with a readable reason when there's no picture */
export type Preview = (visual: AssistantPreviewRequest['visual'], symbols: AssistantPreviewRequest['symbols']) => Promise<PreviewPicture>;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

export function previewer(deps: PreviewDeps): Preview {
  const { store, emit, signal } = deps;
  const waitMs = deps.waitMs ?? 45_000;
  const pollMs = deps.pollMs ?? 500;

  return async (visual, symbols) => {
    const id = `apv_${crypto.randomBytes(8).toString('hex')}`;
    await store.create(id, deps.tenantId, deps.userId);
    emit({ type: 'preview', request: { id, visual, symbols } });
    try {
      const until = Date.now() + waitMs;
      while (!signal.aborted && Date.now() < until) {
        const result = await store.result(id);
        if (result?.status === 'done') return { image: result.image.toString('base64'), ...(result.note ? { note: result.note } : {}) };
        if (result?.status === 'failed') throw new Error(`the browser couldn't draw it: ${result.error}`);
        if (!result) break;
        await sleep(pollMs, signal);
      }
      throw new Error(signal.aborted ? 'the chat was closed' : "the person's browser didn't send the picture in time");
    } finally {
      await store.remove(id).catch(() => undefined);
    }
  };
}
