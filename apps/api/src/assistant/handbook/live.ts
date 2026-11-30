/**
 * The live chapter: connections, tags, live rules and edge agents as apps/api/src/live really
 * runs them, and the traps. Lists come from the code.
 */
import { LIVE_CONNECTION_KINDS, MODBUS_AREAS, MODBUS_TYPES, PURE_FUNCTIONS, TAG_VALUE_TYPES } from '@config-platform/schema';

const list = (items: readonly string[]) => items.join(', ');

export const liveChapter = () => `## How live data works
Creating, changing and deleting connections, rules and agents needs admin; reading needs builder.

### Connections
Every connection: name, enabled, tags (the tag rules, below), viewRoles (empty = everyone; owner and admin always see), agentId (null = runs on the app server; set it to run on an edge agent). Kinds: ${list(LIVE_CONNECTION_KINDS)}.
- websocket: url (ws/wss), headers [{ name, value }], subscribeMessage (sent after connecting), format json | text | number. Each frame is one message.
- mqtt: url (mqtt, mqtts, ws, wss), username, password, clientId, topics (+ one level, # the rest), qos 0–2, format. Tag rules can filter by topic.
- opcua: endpointUrl (opc.tcp://), securityMode, securityPolicy, username, password, nodes [{ key, nodeId }], samplingMs 100–60000. Each change sends the whole object { key: value, … }.
- modbus: host, port (502), unitId (1), intervalMs (≥ 200), points [{ key, area (${list(MODBUS_AREAS)}), address, type (${list(MODBUS_TYPES)}), wordOrder big | little, scale }]. Each poll sends { key: value }.
- http-push: devices send to <app address>/api/live/push/<connectionId> with the connection's token (Authorization: Bearer …); body JSON or text ≤ 256 KB; ?topic= is passed to tag rules. It can't run on an edge agent.
- http-poll: url, headers, intervalSec 1–3600 (10), format. The response body is the message.
- simulator: intervalMs, signals [{ key, pattern, min, max, period, values }], always JSON { key: value }:
  - wave: smooth between min and max, period = seconds per wave.
  - random: wanders inside min..max.
  - counter: starts at min and adds period every tick (max is ignored; never wraps).
  - cycle: takes the texts in values in turn, each for period seconds (default running/stopped).
  - There is no yes/no pattern: use a cycle of "true"/"false" with tag type boolean.
  - A realistic demo: speed wave 30–60 over 20 s; status cycle running, running, running, stopped for 10 s each; count counter step 1.
  - Every save restarts it.
Never ask for or set passwords, tokens or header values: people enter them in Studio > Live. An http-push connection's token and an edge agent's token are shown once, to whoever creates them, and are hidden from you: after creating one, tell the person to open it in Studio > Live and make a new token there.

### Tags come only from tag rules
Messages become tags only through the connection's tags list: [{ tag, value, when?, topic?, type (${list(TAG_VALUE_TYPES)}), unit?, label?, staleAfterSec? }]. There is no automatic flattening: a connection with tags [] makes no tags even though messages arrive (read GET /live/connections/:id/messages to see what arrives, then write the rules).
- value is an expression over message and topic: message.line.speed, message.items[0].v, message["temp-1"], or message for a plain value. Functions: ${list(Object.keys(PURE_FUNCTIONS))} and c ? a : b (no if()). A path that doesn't exist leaves the tag as it was.
- Tag names: dot-separated words, each starting with a letter or _ (line1.speed; line1.0 is invalid, use line1._0). Suggested: <connection-name>.<what>. A tag name can belong to only one connection.
- Values are kept in memory only (no history; empty after a restart until the next message). The time is when the server received it. quality: good, bad (couldn't convert: booleans accept true/1/yes/on/running and false/0/no/off/stopped) or stale (no update for staleAfterSec, or the connection dropped; the last value stays).
- GET /live/tags lists the tags (name, type, unit, label, connection) — not their values. Connection health (state, error, last message) is in GET /live/connections.
- Connection PUT replaces everything: leaving out tags deletes every tag rule, leaving out viewRoles opens it to everyone, leaving out agentId moves it off its edge agent; send header names again (without values) to keep saved header secrets. kind can't change. Every save restarts the connection.

### Using tags
- Pages: {{ live.line1.speed }}; quality and time via liveInfo.tags["line1.speed"].quality / .ts; liveInfo.connected.
- Visuals: bare expressions (live.line1.speed > 0) plus scale, clamp and pick.
- Write tag names out literally — that is how pages and drawings know which tags to receive.

### Live rules: "when a tag changes, write a record"
{ name, enabled, trigger: { tag (one exact tag), when? }, cooldownSec (0), actions }.
- Actions: createRecord { entityId, fields: [{ field, value }] } or updateLatest { entityId, match: [{ field, op: isEmpty | equals, value }], fields } (updates the newest matching record; skipped if none).
- Fields are field names (not ids); entityId takes an id or name; values are expressions over value, previous, tag, ts, now, live.* — text constants need quotes inside: "\\"Line 1\\"".
- With when, it fires when when becomes true (once per change to true). Without when it fires on every change, flooding records for counters and waves — always give when for those.
- Only good-quality changes trigger rules: rules can't detect missing or stale data, and there are no alarms or notifications.
- A rule runs as the person who last saved it, who must stay an admin. Results: the records, GET /live/rules (lastRunAt, lastStatus, lastMessage) and GET /live/rules/:id/runs.
- A ts written into a date-only field takes the UTC date.

### Edge agents
{ name }. The agent runs in Docker inside the factory network (image configplatform/edge-agent with CONFIG_PLATFORM_URL and CONFIG_PLATFORM_AGENT_TOKEN) and connects out to the app; connections run on it when their agentId is set. Offline agent → its connections show disconnected. An agent with connections can't be deleted.`;
