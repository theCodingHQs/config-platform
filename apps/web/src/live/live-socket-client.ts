/**
 * The browser's one live connection, shared by everything on screen. Components register the
 * tags they need; the client subscribes to all of them at once, reconnects on its own, and keeps
 * the latest values and connection states for useSyncExternalStore.
 *
 * Messages can arrive many times a second from many connections. The snapshot changes at once,
 * but listeners hear about it at most once per animation frame, so a burst becomes one render;
 * and a tag whose value didn't change keeps the same object, so screens can tell cheaply whether
 * anything they show moved (see use-live-selector).
 */
import type { LiveClientMessage, LiveConnectionStatus, LiveServerMessage, TagValue } from "@config-platform/schema";
import { LIVE_DATA_AVAILABLE } from "../config";
import { liveSocketUrl } from "./live-api";

export type RecordsChanged = Array<{ entityId: string; entityName: string }>;

export type SocketState = "idle" | "connecting" | "open" | "closed";

export interface LiveSnapshot {
  socket: SocketState;
  values: Record<string, TagValue>;
  connections: Record<string, LiveConnectionStatus & { name: string }>;
}

const PING_MS = 25_000;
const MAX_RETRY_MS = 30_000;

/** Runs `flush` before the next paint (or soon, where there are no frames) */
export const nextFrame = (flush: () => void): void => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => flush());
  else setTimeout(flush, 16);
};

const sameTagValue = (a: TagValue | undefined, b: TagValue) => a !== undefined && a.value === b.value && a.quality === b.quality && a.ts === b.ts;

export class LiveSocketClient {
  private ws: WebSocket | null = null;
  private snapshot: LiveSnapshot = { socket: "idle", values: {}, connections: {} };
  private readonly listeners = new Set<() => void>();
  /** Each registration's tags; the socket subscribes to their union */
  private readonly registrations = new Map<number, string[]>();
  /** Each registration's data entities; changes to their union are passed to record listeners */
  private readonly entityRegistrations = new Map<number, string[]>();
  private readonly recordListeners = new Set<(entities: RecordsChanged) => void>();
  private nextId = 1;
  private retryMs = 1000;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly url: () => string = liveSocketUrl,
    private readonly createSocket: (url: string) => WebSocket = (u) => new WebSocket(u),
    /**
     * How long the socket stays open after the last registration goes. Screens often swap one
     * list of tags for another (a page's tags change, a binding is being typed); without the wait
     * the socket would close, drop every value and reconnect each time.
     */
    private readonly closeDelayMs = 2000,
    /** When listeners hear about changes: once per frame (tests pass one that runs at once) */
    private readonly scheduleNotify: (flush: () => void) => void = nextFrame,
    /** Off on hosts that can't hold the socket open: it stays idle instead of retrying for ever */
    private readonly available: boolean = LIVE_DATA_AVAILABLE,
  ) {}

  private notifyQueued = false;

  /** Starts receiving `tags` (names or groups like "line1"); returns the function that stops it */
  register(tags: string[]): () => void {
    const id = this.nextId++;
    this.registrations.set(id, tags);
    this.ensureOpen();
    this.sendSubscription();
    return () => {
      this.registrations.delete(id);
      this.closeSoonIfUnused();
      this.sendSubscription();
    };
  }

  /** Starts hearing about record changes to these entities (ids or names) */
  watchRecords(entities: string[], onChange: (entities: RecordsChanged) => void): () => void {
    const id = this.nextId++;
    this.entityRegistrations.set(id, entities);
    this.recordListeners.add(onChange);
    this.ensureOpen();
    this.sendWatch();
    return () => {
      this.entityRegistrations.delete(id);
      this.recordListeners.delete(onChange);
      this.closeSoonIfUnused();
      this.sendWatch();
    };
  }

  getSnapshot = (): LiveSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private allTags(): string[] {
    return [...new Set([...this.registrations.values()].flat())].sort();
  }

  private inUse(): boolean {
    return this.registrations.size > 0 || this.entityRegistrations.size > 0;
  }

  private closeSoonIfUnused(): void {
    if (this.inUse() || this.closeTimer) return;
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      if (!this.inUse()) this.close();
    }, this.closeDelayMs);
  }

  private ensureOpen(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = null;
    if (!this.available || this.ws || this.retryTimer) return;
    this.update({ socket: "connecting" });
    const ws = this.createSocket(this.url());
    this.ws = ws;
    ws.onopen = () => {
      this.retryMs = 1000;
      this.update({ socket: "open" });
      this.sendSubscription();
      this.sendWatch();
      this.pingTimer = setInterval(() => this.send({ type: "ping" }), PING_MS);
    };
    ws.onmessage = (event) => this.receive(String(event.data));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.markAllStale();
      if (!this.inUse()) return;
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.ensureOpen();
      }, this.retryMs);
      this.retryMs = Math.min(MAX_RETRY_MS, this.retryMs * 2);
    };
  }

  private close(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.retryTimer = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.update({ socket: "idle", values: {}, connections: {} });
  }

  private subscriptionQueued = false;

  /** Changes made together (one list of tags swapped for another) go out as one message */
  private sendSubscription(): void {
    if (this.subscriptionQueued) return;
    this.subscriptionQueued = true;
    queueMicrotask(() => {
      this.subscriptionQueued = false;
      this.send({ type: "subscribe", tags: this.allTags() });
    });
  }

  private sendWatch(): void {
    this.send({ type: "watchRecords", entities: [...new Set([...this.entityRegistrations.values()].flat())].sort() });
  }

  private send(message: LiveClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private receive(text: string): void {
    let message: LiveServerMessage;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message.type === "snapshot") this.update({ values: this.merged(message.values, true) });
    else if (message.type === "values") {
      const values = this.merged(message.values, false);
      if (values !== this.snapshot.values) this.update({ values });
    }
    else if (message.type === "status") this.update({ connections: message.connections });
    else if (message.type === "records") for (const listener of this.recordListeners) listener(message.entities);
  }

  /** The socket dropped: keep showing the last values, marked stale */
  private markAllStale(): void {
    const values = Object.fromEntries(Object.entries(this.snapshot.values).map(([k, v]) => [k, { ...v, quality: "stale" as const }]));
    this.update({ socket: "closed", values });
  }

  /**
   * The values with `incoming` applied, keeping the object of every tag that didn't change; the
   * same object back when nothing did. `replace`: a full snapshot (tags it leaves out are gone).
   */
  private merged(incoming: Record<string, TagValue>, replace: boolean): Record<string, TagValue> {
    const current = this.snapshot.values;
    const next: Record<string, TagValue> = replace ? {} : { ...current };
    let changed = replace && Object.keys(current).some((k) => !(k in incoming));
    for (const [tag, value] of Object.entries(incoming)) {
      if (sameTagValue(current[tag], value)) next[tag] = current[tag];
      else {
        next[tag] = value;
        changed = true;
      }
    }
    return changed ? next : current;
  }

  private update(patch: Partial<LiveSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    if (this.notifyQueued) return;
    this.notifyQueued = true;
    this.scheduleNotify(() => {
      this.notifyQueued = false;
      for (const listener of this.listeners) listener();
    });
  }
}

export const liveSocketClient = new LiveSocketClient();
