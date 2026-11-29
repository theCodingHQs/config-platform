/**
 * Selective live subscriptions: a component picks the part of the live snapshot it shows, and
 * re-renders only when that part changes. With every tag in one snapshot, subscribing to all of
 * it re-rendered every live screen (the status bar, a drawing being edited…) on every message
 * from any connection.
 */
import { useCallback, useRef, useSyncExternalStore } from "react";
import type { TagValue } from "@config-platform/schema";
import { liveSocketClient, type LiveSnapshot, type LiveSocketClient } from "./live-socket-client";

/**
 * The selected part of the snapshot. `select` and `equal` should be stable (module functions or
 * memoised); a new selection that `equal`s the last keeps the last object.
 */
export function useLiveSelector<T>(select: (snapshot: LiveSnapshot) => T, equal: (a: T, b: T) => boolean, client: LiveSocketClient = liveSocketClient): T {
  const cache = useRef<{ source: LiveSnapshot; select: typeof select; value: T } | null>(null);
  const getSelection = useCallback(() => {
    const source = client.getSnapshot();
    const last = cache.current;
    if (last && last.source === source && last.select === select) return last.value;
    const next = select(source);
    const value = last && equal(last.value, next) ? last.value : next;
    cache.current = { source, select, value };
    return value;
  }, [client, select, equal]);
  return useSyncExternalStore(client.subscribe, getSelection, getSelection);
}

/** Whether a tag is one a reference asks for: the tag itself, a tag in its group, or the tag holding it */
export const tagMatches = (tag: string, ref: string) => tag === ref || tag.startsWith(`${ref}.`) || ref.startsWith(`${tag}.`);

/** The values of the tags `refs` ask for (names or groups like "line1") */
export function pickTagValues(values: Record<string, TagValue>, refs: readonly string[]): Record<string, TagValue> {
  const picked: Record<string, TagValue> = {};
  if (!refs.length) return picked;
  for (const [tag, value] of Object.entries(values)) {
    if (refs.some((ref) => tagMatches(tag, ref))) picked[tag] = value;
  }
  return picked;
}

/** Same tags with the same value objects (the client keeps a tag's object while it's unchanged) */
export function sameTagValues(a: Record<string, TagValue>, b: Record<string, TagValue>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => a[k] === b[k]);
}
