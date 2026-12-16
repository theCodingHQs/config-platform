/**
 * The assistant's "brain": the AI model that reads the conversation and decides which actions to
 * use. Kept behind this small interface so the actions, the conversation loop and the chat panel
 * don't depend on one model's API.
 */

/** A JSON Schema object describing an action's inputs */
export interface JsonSchemaObject {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
  [keyword: string]: unknown;
}

/** An action the brain may ask for */
export interface BrainTool {
  name: string;
  description: string;
  parameters: JsonSchemaObject;
}

export interface BrainToolCall {
  /** The brain's id for this call; its result is sent back with it */
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
}

/** A file or picture that comes with a question, for the brain to look at */
export type BrainAttachment =
  | { kind: 'image'; name: string; mediaType: string; data: string }
  | { kind: 'pdf'; name: string; data: string }
  | { kind: 'text'; name: string; text: string }
  /** A picture or PDF on the web, from a link in the question (the brain's service fetches it) */
  | { kind: 'link'; url: string; pdf: boolean };

/** A picture an action hands back for the brain to look at (e.g. a drawing it asked to see) */
export interface BrainImage {
  mediaType: 'image/png' | 'image/jpeg';
  /** base64 */
  data: string;
}

export type BrainMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string; attachments?: BrainAttachment[] }
  /** `raw` is the brain's own reply as it came, sent back unchanged on the next turn */
  | { role: 'assistant'; content: string; toolCalls?: BrainToolCall[]; raw?: unknown }
  | { role: 'tool'; name: string; content: string; callId?: string; images?: BrainImage[] };

/** What one turn used, for the workspace's monthly budget */
export interface BrainUsage {
  inputTokens: number;
  outputTokens: number;
  /** Estimated from list prices */
  costUsd: number;
}

export interface BrainReply {
  text: string;
  toolCalls: BrainToolCall[];
  raw?: unknown;
  usage?: BrainUsage;
  /**
   * The reply reached the most one reply may write while asking for actions. Those actions are
   * incomplete, so none is given (and the reply can't be sent back); it was still paid for.
   */
  cutOff?: boolean;
}

export interface Brain {
  /** Shown to people, e.g. "Claude Opus 5.5" */
  readonly model: string;
  /** One turn of the conversation. The reply's text is passed to `onText` as it is written. */
  reply(
    messages: BrainMessage[],
    tools: BrainTool[],
    onText: (text: string) => void,
    signal: AbortSignal
  ): Promise<BrainReply>;
}

/**
 * The brain could not be reached or refused the request; the message is shown to the person.
 * `usage` is what a reply that came back unusable still cost.
 */
export class BrainError extends Error {
  constructor(
    message: string,
    readonly usage?: BrainUsage
  ) {
    super(message);
    this.name = 'BrainError';
  }
}
