/**
 * Whether the assistant is on, with which Claude key, and each workspace's monthly budget.
 * Platform admins set these on Platform setup; the server's environment can set them instead
 * (ASSISTANT_BRAIN=claude, ASSISTANT_ANTHROPIC_API_KEY, ASSISTANT_MONTHLY_LIMIT_USD), which locks
 * the screen.
 */
import { createHash } from 'node:crypto';
import type { AssistantBrain } from '@config-platform/schema';
import { platformSettings } from '../platform/platform-settings.js';
import type { Brain } from './brain.js';
import { ClaudeBrain } from './claude-brain.js';

export interface AssistantConfig {
  brain: AssistantBrain;
  apiKey: string | null;
  /** US dollars per workspace per calendar month; 0 = no limit */
  monthlyLimitUsd: number;
}

/** A brain that can also say whether it is able to answer right now */
export type CheckedBrain = Brain & { problem(): Promise<string | null> };

export function readAssistantConfig(): AssistantConfig {
  const view = platformSettings.assistant();
  return { brain: view.brain, apiKey: view.brain === 'claude' ? platformSettings.assistantApiKey() : null, monthlyLimitUsd: view.monthlyLimitUsd };
}

let cached: { keyHash: string; brain: ClaudeBrain } | null = null;
let forTests: CheckedBrain | null = null;

/** The brain for these settings (kept between questions), or null when off or without a key */
export function brainFor(config: AssistantConfig): CheckedBrain | null {
  if (config.brain !== 'claude') return null;
  if (forTests) return forTests;
  if (!config.apiKey) return null;
  const keyHash = createHash('sha256').update(config.apiKey).digest('hex');
  if (cached?.keyHash !== keyHash) cached = { keyHash, brain: ClaudeBrain.withKey(config.apiKey) };
  return cached.brain;
}

/** Tests only: answer with this brain instead of Claude (null puts Claude back) */
export function setBrainForTests(brain: CheckedBrain | null): void {
  forTests = brain;
}
