import { z } from 'zod';

/**
 * Saved assistant chats, per person and workspace, so a chat survives closing the panel or the
 * browser and older ones can be opened again. Storing them costs no Claude credit; only asking a
 * question does. To stay tidy, each person keeps their latest `recent` chats; pinned chats (up to
 * `pinned`) are never removed.
 */
export const ASSISTANT_CHAT_LIMITS = { recent: 30, pinned: 20, turns: 100 } as const;

export const AssistantChatIdSchema = z.string().regex(/^ac_[a-z0-9]{8,32}$/, 'Not a chat id');

/** One turn as the panel shows it (questions, answers, progress lines, proposals and their outcome) */
export const AssistantStoredTurnSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    text: z.string().max(60_000),
    steps: z.array(z.string().max(500)).max(200).optional(),
    parts: z.array(z.record(z.unknown())).max(200).optional(),
    proposals: z.record(z.record(z.unknown())).optional(),
    error: z.string().max(2000).optional(),
    stopped: z.boolean().optional(),
    pending: z.boolean().optional(),
  })
  .passthrough();
export type AssistantStoredTurn = z.infer<typeof AssistantStoredTurnSchema>;

export const AssistantChatSaveInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  turns: z.array(AssistantStoredTurnSchema).min(1).max(ASSISTANT_CHAT_LIMITS.turns),
});
export type AssistantChatSaveInput = z.infer<typeof AssistantChatSaveInputSchema>;

export const AssistantChatUpdateInputSchema = z
  .object({ title: z.string().trim().min(1).max(120).optional(), pinned: z.boolean().optional() })
  .refine((v) => v.title !== undefined || v.pinned !== undefined, 'Say what to change');
export type AssistantChatUpdateInput = z.infer<typeof AssistantChatUpdateInputSchema>;

export interface AssistantChatSummary {
  id: string;
  title: string;
  pinned: boolean;
  /** Questions and answers in it */
  turnCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantChat extends AssistantChatSummary {
  turns: AssistantStoredTurn[];
}
