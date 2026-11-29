/**
 * Which server runs live connections and rules: the one holding a Postgres advisory lock. The
 * lock lives as long as its database connection, so when the leader stops, another server takes
 * over within seconds. A single server simply becomes the leader.
 *
 * The leader checks that connection every few seconds. A connection can die without reporting an
 * error (an idle database or network drop): the lock was gone, but this server never noticed, so
 * every live connection stopped until a restart. Now a failed or hung check counts as lost.
 */
import type { Pool, PoolClient } from 'pg';

export interface LeaderLock {
  /** Calls `onChange` whenever this server becomes, or stops being, the leader */
  start(onChange: (isLeader: boolean) => void): void;
  stop(): Promise<void>;
}

/** Any fixed number shared by all servers of this app: "live connections leader" */
const LOCK_KEY = 72_046_101;
const RETRY_MS = 5000;
/** How often the leader checks its lock connection, and how long a check may take */
const CHECK_MS = 15_000;
const CHECK_TIMEOUT_MS = 5000;

export interface LeaderLockTiming {
  retryMs?: number;
  checkMs?: number;
  checkTimeoutMs?: number;
}

export class PgLeaderLock implements LeaderLock {
  private client: PoolClient | null = null;
  private timer: NodeJS.Timeout | null = null;
  private checkTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private onChange: (isLeader: boolean) => void = () => undefined;
  private readonly retryMs: number;
  private readonly checkMs: number;
  private readonly checkTimeoutMs: number;

  constructor(
    private readonly pool: Pool,
    timing: LeaderLockTiming = {},
  ) {
    this.retryMs = timing.retryMs ?? RETRY_MS;
    this.checkMs = timing.checkMs ?? CHECK_MS;
    this.checkTimeoutMs = timing.checkTimeoutMs ?? CHECK_TIMEOUT_MS;
  }

  start(onChange: (isLeader: boolean) => void): void {
    this.onChange = onChange;
    void this.tryAcquire();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.checkTimer) clearTimeout(this.checkTimer);
    const client = this.client;
    this.client = null;
    if (client) {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
      client.release();
    }
  }

  private async tryAcquire(): Promise<void> {
    if (this.stopped) return;
    let client: PoolClient | null = null;
    try {
      client = await this.pool.connect();
      const res = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY]);
      if (res.rows[0]?.ok) {
        const held = client;
        this.client = held;
        held.on('error', () => this.lost(held));
        this.onChange(true);
        this.scheduleCheck(held);
        return;
      }
      client.release();
    } catch (err) {
      client?.release(true);
      console.error('[live] leader check failed, retrying:', (err as Error).message);
    }
    this.timer = setTimeout(() => void this.tryAcquire(), this.retryMs);
    this.timer.unref();
  }

  /** A quick query on the lock's connection; no answer in time means the connection (and lock) is gone */
  private scheduleCheck(client: PoolClient): void {
    this.checkTimer = setTimeout(async () => {
      if (this.stopped || this.client !== client) return;
      let timeout: NodeJS.Timeout | undefined;
      const alive = await Promise.race([
        client.query('SELECT 1').then(() => true, () => false),
        new Promise<boolean>((resolve) => {
          timeout = setTimeout(() => resolve(false), this.checkTimeoutMs);
          timeout.unref?.();
        }),
      ]);
      clearTimeout(timeout);
      if (this.stopped || this.client !== client) return;
      if (alive) return this.scheduleCheck(client);
      console.error('[live] the leader lock connection stopped answering; taking the lead again');
      this.lost(client);
    }, this.checkMs);
    this.checkTimer.unref?.();
  }

  private lost(client: PoolClient): void {
    if (this.client !== client) return;
    this.client = null;
    if (this.checkTimer) clearTimeout(this.checkTimer);
    client.release(true);
    this.onChange(false);
    this.timer = setTimeout(() => void this.tryAcquire(), this.retryMs);
    this.timer.unref();
  }
}

/** Always the leader (tests, and when clustering is switched off) */
export class SoloLeaderLock implements LeaderLock {
  start(onChange: (isLeader: boolean) => void): void {
    onChange(true);
  }
  async stop(): Promise<void> {}
}
