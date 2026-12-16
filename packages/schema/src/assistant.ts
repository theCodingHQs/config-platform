import { z } from 'zod';

/**
 * The Studio assistant: a chat panel that answers questions about the app and the workspace's
 * own setup and data, and builds things (entities, pages, export templates, visuals…) once the
 * person applies the changes it proposes. Claude (Anthropic) is its brain, on the customer's own
 * Claude account; the server reaches the app only through the same API the screens use, with the
 * signed-in person's own permissions.
 */

/** Whether the assistant is off, or answers with Claude */
export const AssistantBrainSchema = z.enum(['off', 'claude']);
export type AssistantBrain = z.infer<typeof AssistantBrainSchema>;

/**
 * Files a person can give the assistant for reference: images (screenshots, designs), PDFs
 * (specs, drawings), spreadsheets and text. They are kept with the chat, so later questions in
 * it can still use them; the latest `perChat` of them are sent along with each question.
 */
export const ASSISTANT_FILE_LIMITS = {
  perMessage: 5,
  perChat: 10,
  imageBytes: 5 * 1024 * 1024,
  pdfBytes: 8 * 1024 * 1024,
  pdfPages: 40,
  /** Spreadsheets and text, after turning them into text */
  textChars: 60_000,
  /** Everything one person keeps attached, across their chats */
  totalBytes: 150 * 1024 * 1024,
} as const;

/** What the file picker offers */
export const ASSISTANT_FILE_ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.xlsx,.csv,.txt,.md,.json';

export type AssistantAttachmentKind = 'image' | 'pdf' | 'sheet' | 'text';

export const AssistantFileIdSchema = z.string().regex(/^af_[a-z0-9]{8,32}$/, 'Not a file id');

/** An attached file, as the panel shows it */
export interface AssistantAttachment {
  id: string;
  name: string;
  kind: AssistantAttachmentKind;
  /** Bytes as uploaded */
  size: number;
  /** Anything worth knowing, e.g. "first 500 of 2,340 rows" */
  note?: string;
}

export const AssistantMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(20_000),
  /** Files attached to this question */
  attachments: z.array(AssistantFileIdSchema).max(ASSISTANT_FILE_LIMITS.perMessage).optional(),
});
export type AssistantMessage = z.infer<typeof AssistantMessageSchema>;

export const AssistantChatInputSchema = z.object({
  /** The conversation so far, oldest first; the last one is the new question. */
  messages: z.array(AssistantMessageSchema).min(1).max(40),
  /** The screen the person has open (its address), so "this template" can be understood. */
  screen: z.string().max(500).optional(),
});
export type AssistantChatInput = z.infer<typeof AssistantChatInputSchema>;

/** One change in a proposal, as the person sees it before applying it */
export interface AssistantChangeView {
  /** What the app will do, worked out by the server from the request ("Create an entity") */
  action: string;
  /** The assistant's own words for it ("Machines, with 6 fields") */
  summary: string;
  /** Deletes something, or takes away access */
  danger: boolean;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  /** What is sent, for people who want to check the details */
  body?: unknown;
}

/** Changes the assistant wants to make; nothing happens until the person applies them */
export interface AssistantProposalView {
  id: string;
  title: string;
  changes: AssistantChangeView[];
}

export type AssistantProposalStatus = 'pending' | 'approved' | 'declined' | 'applied' | 'failed' | 'expired';

/** The outcome of one change after the person applied a proposal */
export interface AssistantChangeResult {
  action: string;
  ok: boolean;
  /** What went wrong, for a change that failed */
  message?: string;
}

/** The person's answer to a proposal */
export const AssistantDecisionInputSchema = z.object({ apply: z.boolean() });
export type AssistantDecisionInput = z.infer<typeof AssistantDecisionInputSchema>;

/**
 * A drawing the assistant wants to see: the person's browser draws it (with the app's own drawing
 * code, theme and live values) and sends a picture back. `symbols` are symbols the drawing places
 * that aren't saved yet, under the ref the drawing uses (e.g. "<<1.id>>").
 */
export interface AssistantPreviewRequest {
  id: string;
  visual: { name: string; kind: 'drawing' | 'symbol'; definition: unknown };
  symbols: Array<{ ref: string; definition: unknown }>;
}

/** Longest side of a preview picture, in pixels (Claude scales larger pictures down anyway) */
export const ASSISTANT_PREVIEW_MAX_SIDE = 1568;

export const AssistantPreviewIdSchema = z.string().regex(/^apv_[a-z0-9]{8,32}$/);

/** The browser's answer: a PNG picture (base64), or why it couldn't draw one */
export const AssistantPreviewInputSchema = z.union([
  z.object({
    image: z.string().min(16).max(8_000_000),
    /** e.g. "dark mode" */
    note: z.string().max(300).optional(),
  }),
  z.object({ error: z.string().min(1).max(500) }),
]);
export type AssistantPreviewInput = z.infer<typeof AssistantPreviewInputSchema>;

/** What the chat endpoint streams back, one JSON object per line. */
export type AssistantEvent =
  /** Something the assistant is looking at, shown as a progress line ("Looking at Orders") */
  | { type: 'step'; text: string }
  /** More of the answer's text */
  | { type: 'text'; text: string }
  /** Changes waiting for the person to apply or decline them */
  | { type: 'proposal'; proposal: AssistantProposalView }
  /** What became of a proposal: applied (with each change's outcome), declined, or not answered */
  | { type: 'proposal-result'; id: string; status: AssistantProposalStatus; results?: AssistantChangeResult[] }
  /** Draw this visual and send the picture back (POST /assistant/previews/:id) */
  | { type: 'preview'; request: AssistantPreviewRequest }
  /** Sent while waiting for the person, so proxies keep the connection open */
  | { type: 'ping' }
  | { type: 'done' }
  | { type: 'error'; message: string };

export interface AssistantStatus {
  /** Whether this person can use the assistant at all (it is on, and their role may use it). */
  available: boolean;
  brain: AssistantBrain;
  /** The model's name, shown under the panel title ("Claude Opus 5.5"). */
  model?: string;
  /** Set when the assistant is on but can't answer right now (no key, key refused, no internet). */
  problem?: string;
}

/** One workspace's assistant use this month, for platform admins */
export interface AssistantUsageRow {
  tenantId: string;
  workspace: string;
  questions: number;
  /** Estimated from Claude's token counts and list prices */
  costUsd: number;
}
