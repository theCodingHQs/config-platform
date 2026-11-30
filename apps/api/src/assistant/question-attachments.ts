/**
 * What comes with each question for the brain: the files attached in the chat (the latest
 * ASSISTANT_FILE_LIMITS.perChat of them, so later questions can still use them) and pictures or
 * PDFs linked in the text (Anthropic fetches those itself; this server never does).
 */
import { ASSISTANT_FILE_LIMITS, type AssistantMessage } from '@config-platform/schema';
import type { BrainAttachment } from './brain.js';
import type { ChatOwner } from './chat-history.js';
import { attachmentStore, type StoredFile } from './attachment-store.js';

export type RunMessage = Pick<AssistantMessage, 'role' | 'content'> & { attachments?: BrainAttachment[] };

/** Most links sent along with one question, newest first */
const MAX_LINKS = 5;
const PICTURE_OR_PDF = /\.(png|jpe?g|gif|webp|pdf)$/i;

/** Picture and PDF links in a text (https only), judged by the end of their path */
export function linksIn(text: string): Array<{ url: string; pdf: boolean }> {
  const out: Array<{ url: string; pdf: boolean }> = [];
  for (const [found] of text.matchAll(/https:\/\/[^\s<>"'`]+/g)) {
    // Punctuation after a link in a sentence isn't part of it
    let url = found;
    while (url && ').,!?;:]'.includes(url.at(-1)!)) url = url.slice(0, -1);
    try {
      const type = PICTURE_OR_PDF.exec(new URL(url).pathname)?.[1];
      if (type) out.push({ url, pdf: type.toLowerCase() === 'pdf' });
    } catch {
      /* not a web address after all */
    }
  }
  return out;
}

function asAttachment(file: StoredFile): BrainAttachment {
  if (file.kind === 'image' && file.data) return { kind: 'image', name: file.name, mediaType: file.mediaType, data: file.data.toString('base64') };
  if (file.kind === 'pdf' && file.data) return { kind: 'pdf', name: file.name, data: file.data.toString('base64') };
  return { kind: 'text', name: file.note ? `${file.name} (${file.note})` : file.name, text: file.text ?? '' };
}

export async function withAttachments(owner: ChatOwner, messages: AssistantMessage[]): Promise<RunMessage[]> {
  // The newest files and links count; older ones are left out once there are too many
  const keepIds = new Set<string>();
  const keepLinks = new Set<string>();
  for (const m of [...messages].reverse()) {
    if (m.role !== 'user') continue;
    for (const id of [...(m.attachments ?? [])].reverse()) if (keepIds.size < ASSISTANT_FILE_LIMITS.perChat) keepIds.add(id);
    for (const link of linksIn(m.content).reverse()) if (keepLinks.size < MAX_LINKS) keepLinks.add(link.url);
  }
  const files = new Map((await attachmentStore.load(owner, [...keepIds])).map((f) => [f.id, f]));

  return messages.map((m) => {
    if (m.role !== 'user') return { role: m.role, content: m.content };
    const attachments: BrainAttachment[] = [
      ...(m.attachments ?? []).flatMap((id) => (files.has(id) ? [asAttachment(files.get(id)!)] : [])),
      ...linksIn(m.content).flatMap((l) => (keepLinks.has(l.url) ? [{ kind: 'link' as const, ...l }] : [])),
    ];
    const missing = (m.attachments ?? []).filter((id) => keepIds.has(id) && !files.has(id)).length;
    const gone = missing === 1 ? 'A file attached here is' : String(missing) + ' files attached here are';
    const content = missing ? `${m.content}\n(${gone} no longer available.)` : m.content;
    return attachments.length ? { role: 'user', content, attachments } : { role: 'user', content };
  });
}
