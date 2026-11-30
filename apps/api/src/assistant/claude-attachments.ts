/**
 * Attached files and picture links as Claude content blocks: images as images, PDFs as documents
 * (Claude reads their text and sees their pages), spreadsheets and text as plain-text documents,
 * and links as images or PDFs Anthropic fetches itself (this server never fetches them).
 * A link Anthropic can't open is swapped for a note, so the question is still answered.
 */
import type Anthropic from '@anthropic-ai/sdk';
import type { BrainAttachment } from './brain.js';

type Block = Anthropic.Beta.BetaContentBlockParam;
type ImageMediaType = Anthropic.Beta.BetaBase64ImageSource['media_type'];

export function attachmentBlock(a: BrainAttachment): Block {
  switch (a.kind) {
    case 'image':
      return { type: 'image', source: { type: 'base64', media_type: a.mediaType as ImageMediaType, data: a.data } };
    case 'pdf':
      return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.data }, title: a.name };
    case 'text':
      return { type: 'document', source: { type: 'text', media_type: 'text/plain', data: a.text }, title: a.name };
    case 'link':
      return a.pdf ? { type: 'document', source: { type: 'url', url: a.url } } : { type: 'image', source: { type: 'url', url: a.url } };
  }
}

/** A question with what came with it: the files first, then the words */
export function userContent(text: string, attachments: BrainAttachment[] | undefined): string | Block[] {
  if (!attachments?.length) return text;
  return [...attachments.map(attachmentBlock), { type: 'text', text }];
}

/** The web address of a linked picture or PDF block, else null */
function linkOf(b: unknown): string | null {
  const source = (b as { source?: { type?: string; url?: unknown } } | null)?.source;
  return source?.type === 'url' && typeof source.url === 'string' ? source.url : null;
}

/** The links in a request (a "couldn't download" refusal may be about one of them) */
export function linkUrls(messages: Anthropic.Beta.BetaMessageParam[]): string[] {
  return messages.flatMap((m) => (m.role === 'user' && Array.isArray(m.content) ? m.content.map(linkOf).filter((u): u is string => Boolean(u)) : []));
}

/** The same conversation with the links in `bad` replaced by a note that they couldn't be opened */
export function withoutLinks(messages: Anthropic.Beta.BetaMessageParam[], bad: ReadonlySet<string>): Anthropic.Beta.BetaMessageParam[] {
  const badUrl = (b: unknown) => {
    const url = linkOf(b);
    return url && bad.has(url) ? url : null;
  };
  return messages.map((m) => {
    if (m.role !== 'user' || !Array.isArray(m.content) || !m.content.some(badUrl)) return m;
    const content = m.content.map((b): Block => {
      const url = badUrl(b);
      return url ? { type: 'text', text: `(The ${b.type === 'document' ? 'PDF' : 'picture'} at ${url} couldn't be opened; say so.)` } : b;
    });
    return { ...m, content };
  });
}
