import { describe, it, expect } from 'vitest';
import type { Pool } from 'pg';
import { PgLeaderLock } from '../src/live/cluster/leader-lock.js';

/** A database connection that holds the lock, and can be told to stop answering */
class FakeClient {
  hang = false;
  released: 'kept' | 'destroyed' | null = null;
  async query(sql: string): Promise<{ rows: any[] }> {
    if (sql.includes('pg_try_advisory_lock')) return { rows: [{ ok: true }] };
    if (sql === 'SELECT 1' && this.hang) return new Promise(() => {}); // never answers
    return { rows: [] };
  }
  on() {
    return this;
  }
  release(destroy?: boolean) {
    this.released = destroy ? 'destroyed' : 'kept';
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function setup() {
  const clients: FakeClient[] = [];
  const pool = { connect: async () => clients[clients.push(new FakeClient()) - 1] } as unknown as Pool;
  const changes: boolean[] = [];
  const lock = new PgLeaderLock(pool, { retryMs: 20, checkMs: 20, checkTimeoutMs: 20 });
  lock.start((leader) => changes.push(leader));
  return { lock, clients, changes };
}

describe('live leader lock', () => {
  it('keeps the lead while its connection answers the checks', async () => {
    const { lock, changes } = setup();
    await wait(150);
    expect(changes).toEqual([true]);
    await lock.stop();
  });

  it('takes the lead again when its connection silently stops answering (live data froze until a restart)', async () => {
    const { lock, clients, changes } = setup();
    await wait(30);
    expect(changes).toEqual([true]);
    clients[0].hang = true;
    await wait(150);
    // The silent connection is dropped (which frees its lock) and a new one takes the lead
    expect(clients[0].released).toBe('destroyed');
    expect(changes.slice(0, 3)).toEqual([true, false, true]);
    expect(clients.length).toBeGreaterThanOrEqual(2);
    await lock.stop();
  });
});
