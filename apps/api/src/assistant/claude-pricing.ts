/**
 * What a Claude reply cost, estimated from its token counts and Anthropic's list prices (US
 * dollars per million tokens). Used for each workspace's monthly assistant budget; Anthropic's
 * invoice is the real figure.
 */
interface Prices {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

const PRICES: Record<string, Prices> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};
/** Any other model (e.g. a fallback after a refusal): priced as the dearer Opus models, to be safe */
const OTHER: Prices = { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 };

export interface TokenCounts {
  model?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

export interface ClaudeUsage extends TokenCounts {
  /** One entry per attempt when a fallback model also ran; the top level covers only the last */
  iterations?: TokenCounts[] | null;
}

function cost(t: TokenCounts, defaultModel: string): number {
  const p = PRICES[t.model ?? defaultModel] ?? OTHER;
  return (
    ((t.input_tokens ?? 0) * p.input +
      (t.output_tokens ?? 0) * p.output +
      (t.cache_read_input_tokens ?? 0) * p.cacheRead +
      (t.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    1_000_000
  );
}

const inputOf = (t: TokenCounts) => (t.input_tokens ?? 0) + (t.cache_read_input_tokens ?? 0) + (t.cache_creation_input_tokens ?? 0);

/** Tokens read and written, and the estimated cost, across every attempt of one reply */
export function usageCost(usage: ClaudeUsage, model: string): { inputTokens: number; outputTokens: number; costUsd: number } {
  const parts = usage.iterations?.length ? usage.iterations : [usage];
  return {
    inputTokens: parts.reduce((s, t) => s + inputOf(t), 0),
    outputTokens: parts.reduce((s, t) => s + (t.output_tokens ?? 0), 0),
    costUsd: parts.reduce((s, t) => s + cost(t, model), 0),
  };
}
