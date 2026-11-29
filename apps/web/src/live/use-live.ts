/**
 * React access to live data. Pages don't call these directly: the page runtime finds the tags a
 * page uses ({{ live.line1.speed }}) and puts them in its expression scope as `live` (values)
 * and `liveInfo` (quality, time, connection states).
 *
 * Each caller re-renders only when its own tags change (or the socket or, when asked, the
 * connection states): other tags updating elsewhere on screen don't touch it.
 */
import { useCallback, useEffect, useMemo } from "react";
import { liveTagRefs, nestTagValues, type TagValue } from "@config-platform/schema";
import { liveSocketClient, type LiveSnapshot, type LiveSocketClient } from "./live-socket-client";
import { pickTagValues, sameTagValues, useLiveSelector } from "./use-live-selector";

const NO_CONNECTIONS: LiveSnapshot["connections"] = {};

/** Keeps `tags` (names or groups) coming over the socket, without re-rendering on them */
export function useLiveRegistration(tags: string[], client: LiveSocketClient = liveSocketClient): void {
  const key = [...tags].sort().join("|");
  useEffect(() => {
    if (!key) return;
    return client.register(key.split("|"));
  }, [key, client]);
}

/**
 * Live values of `tags` (names or groups); nothing is opened when the list is empty. `values`
 * holds only those tags; `connections` is filled when `withConnections` is set.
 */
export function useLiveSnapshot(tags: string[], client: LiveSocketClient = liveSocketClient, withConnections = false): LiveSnapshot {
  useLiveRegistration(tags, client);
  const key = [...tags].sort().join("|");
  const select = useCallback(
    (s: LiveSnapshot): LiveSnapshot => ({
      socket: s.socket,
      values: pickTagValues(s.values, key ? key.split("|") : []),
      connections: withConnections ? s.connections : NO_CONNECTIONS,
    }),
    [key, withConnections],
  );
  return useLiveSelector(select, sameSelection, client);
}

const sameSelection = (a: LiveSnapshot, b: LiveSnapshot) => a.socket === b.socket && a.connections === b.connections && sameTagValues(a.values, b.values);

export interface LiveScope {
  /** {{ live.line1.speed }} */
  live: Record<string, any>;
  /** {{ liveInfo.tags["line1.speed"].quality }}, {{ liveInfo.connected }} */
  liveInfo: {
    connected: boolean;
    tags: Record<string, TagValue>;
    connections: LiveSnapshot["connections"];
  };
}

/** liveInfo.tags["line1.speed"] (or with ' quotes, or escaped quotes inside JSON text) */
const INFO_TAG_REF = /liveInfo\.tags\[\s*\\?["']([^"'\\]+)\\?["']\s*\]/g;

const EMPTY_SCOPE: LiveScope ={ live: {}, liveInfo: { connected: false, tags: {}, connections: {} } };

/** The `live` part of a page's expression scope, for the tags its definition mentions */
export function useLiveScope(definition: unknown, client?: LiveSocketClient): LiveScope {
  const text = useMemo(() => (definition ? JSON.stringify(definition) : ""), [definition]);
  // Tags read as {{ live.line1.speed }}, and as {{ liveInfo.tags["line1.speed"] }} for their quality or time
  const refs = useMemo(() => [...new Set([...liveTagRefs(text), ...[...text.matchAll(INFO_TAG_REF)].map((m) => m[1])])], [text]);
  // A page can show the connection ({{ liveInfo.connected }}) without using a tag itself, when its
  // live values are all inside a visual: the socket is shared, so it still reports the visual's
  const usesInfo = useMemo(() => /\bliveInfo\b/.test(text), [text]);
  const snapshot = useLiveSnapshot(refs, client, usesInfo);
  return useMemo(() => {
    if (refs.length === 0 && !usesInfo) return EMPTY_SCOPE;
    return {
      live: nestTagValues(snapshot.values),
      liveInfo: { connected: snapshot.socket === "open", tags: snapshot.values, connections: snapshot.connections },
    };
  }, [refs.length, usesInfo, snapshot]);
}
