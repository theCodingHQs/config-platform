/**
 * Keeps one person from overloading the assistant (or running up the bill): one question at a
 * time each, and at most QUESTIONS_PER_HOUR an hour. Counted on this server; with several
 * servers each keeps its own count, which is close enough for this purpose.
 */
export const QUESTIONS_PER_HOUR = 40;
const HOUR = 60 * 60 * 1000;

export class AssistantLimits {
  private readonly running = new Set<string>();
  private readonly asked = new Map<string, number[]>();

  constructor(private readonly perHour = QUESTIONS_PER_HOUR) {}

  /** Starts a question for this person, or says why not; `done` must be called when it ends */
  start(userId: string, now = Date.now()): { ok: true; done: () => void } | { ok: false; message: string } {
    if (this.running.has(userId)) return { ok: false, message: 'Your previous question is still being answered. Wait for it, or stop it first.' };
    const recent = (this.asked.get(userId) ?? []).filter((t) => now - t < HOUR);
    if (recent.length >= this.perHour) {
      const minutes = Math.max(1, Math.ceil((recent[0] + HOUR - now) / 60_000));
      return { ok: false, message: `You've asked ${this.perHour} questions in the last hour, the most allowed. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` };
    }
    recent.push(now);
    this.asked.set(userId, recent);
    this.running.add(userId);
    let ended = false;
    return {
      ok: true,
      done: () => {
        if (ended) return;
        ended = true;
        this.running.delete(userId);
      },
    };
  }
}

export const assistantLimits = new AssistantLimits();
