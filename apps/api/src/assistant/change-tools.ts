/**
 * The assistant's actions for building: learn an area's API (api_reference, find_icons), read
 * anything the person may read (api_read), and propose changes (propose_changes), which the
 * person applies or declines. Proposals are checked first with the same schemas the server
 * uses, so the person isn't asked to apply something the server would refuse.
 */
import { AllowedIconNameSchema } from '@config-platform/schema';
import { API_AREA_NAMES, API_AREAS, API_ROUTES, findRoute, type ApiArea, type ApiMethod } from './api-catalog.js';
import { referenceFor } from './api-reference.js';
import { isDeferred, referencedChanges } from './change-placeholders.js';
import { apiError, type PlannedChange } from './apply-changes.js';
import type { AssistantTool } from './assistant-tools.js';
import { withoutSecrets } from './secrets.js';

const WRITE_METHODS: ApiMethod[] = ['POST', 'PUT', 'PATCH', 'DELETE'];
export const MAX_CHANGES = 50;
/** Long enough for a whole page or export template */
const READ_LIMIT = 40_000;

/** What is wrong with proposed changes, for the assistant to fix (empty when they can be shown) */
export function checkChanges(changes: unknown): string[] {
  if (!Array.isArray(changes) || !changes.length) return ['Give at least one change.'];
  if (changes.length > MAX_CHANGES) return [`At most ${MAX_CHANGES} changes in one proposal; split the work.`];
  const problems: string[] = [];
  changes.forEach((c: any, i) => {
    const n = i + 1;
    const method = String(c?.method ?? '').toUpperCase() as ApiMethod;
    const path = typeof c?.path === 'string' ? c.path : '';
    if (!WRITE_METHODS.includes(method) || !path.startsWith('/')) {
      problems.push(`Change ${n}: needs a method (${WRITE_METHODS.join(', ')}) and a path starting with /.`);
      return;
    }
    if (typeof c.summary !== 'string' || !c.summary.trim()) problems.push(`Change ${n}: give a summary for the person.`);
    const route = findRoute(method, path);
    if (!route) {
      problems.push(`Change ${n}: ${method} ${path} isn't available to the assistant. Read api_reference for the routes.`);
      return;
    }
    const later = referencedChanges([c.path, c.body]).filter((k) => k >= n);
    if (later.length) problems.push(`Change ${n} uses <<${later[0]}.…>>, but only earlier changes can be used.`);
    for (const p of route.check?.(c.body) ?? []) problems.push(`Change ${n} (${route.does}): ${p}`);
    // Bodies that need earlier changes' results are checked by the server when they run
    if (!route.body || isDeferred(c.body)) return;
    const parsed = route.body.safeParse(c.body ?? undefined);
    if (!parsed.success) {
      for (const issue of parsed.error.issues.slice(0, 8)) {
        problems.push(`Change ${n} (${route.does}): ${issue.path.join('.') || 'body'}: ${issue.message}`);
      }
    }
  });
  return problems;
}

const readablePaths = () =>
  API_ROUTES.filter((r) => r.method === 'GET')
    .map((r) => r.path)
    .join(', ');

function splitQuery(path: string, query: unknown): { bare: string; query: Record<string, string> } {
  const [bare, search = ''] = path.split('?');
  const out: Record<string, string> = Object.fromEntries(new URLSearchParams(search));
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) out[k] = String(v);
  }
  return { bare, query: out };
}

export const CHANGE_TOOLS: AssistantTool[] = [
  {
    name: 'api_reference',
    description:
      "Read how to build in one area: its routes, the exact request bodies, and (for pages and export templates) the blocks, actions, starters and an example. Read it before proposing changes in that area.",
    parameters: {
      type: 'object',
      properties: { area: { type: 'string', enum: API_AREA_NAMES, description: API_AREA_NAMES.map((a) => `${a}: ${API_AREAS[a]}`).join('; ') } },
      required: ['area'],
      additionalProperties: false,
    },
    maxResultChars: 60_000,
    describe: (a) => `Reading how to build: ${a.area}`,
    run: async (a) => {
      if (!API_AREA_NAMES.includes(a.area)) return `No area "${a.area}". Areas: ${API_AREA_NAMES.join(', ')}.`;
      return referenceFor(a.area as ApiArea);
    },
  },
  {
    name: 'find_icons',
    description: 'Find icon names (for entities, pages, folders, buttons, stats) by words, e.g. "machine gear".',
    parameters: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'], additionalProperties: false },
    describe: (a) => `Looking for icons: ${a.words}`,
    run: async (a) => {
      const words = String(a.words ?? '')
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean);
      const names = (AllowedIconNameSchema.options as readonly string[]).filter((n) => words.some((w) => n.toLowerCase().includes(w)));
      return names.length ? names.slice(0, 40).join(', ') : 'No icon matches those words; try others (e.g. box, chart, user, settings).';
    },
  },
  {
    name: 'api_read',
    description:
      'Read from the app as the person (GET): full details with ids and versions, e.g. /schema/entities, /pages/<id> (whole draft), /export-templates/<id>, /visuals/<id>, /live/tags, /members. Use it before changing something that exists.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Starts after /api, e.g. /pages/p_1a2b' },
        query: { type: 'object', description: 'Query parameters, e.g. { "limit": "20" }', additionalProperties: { type: 'string' } },
      },
      required: ['path'],
      additionalProperties: false,
    },
    maxResultChars: READ_LIMIT + 200,
    describe: (a) => `Reading ${String(a.path ?? '').split('?')[0]}`,
    run: async (a, ctx) => {
      const { bare, query } = splitQuery(String(a.path ?? ''), a.query);
      if (!findRoute('GET', bare)) return `GET ${bare} isn't available to the assistant. Readable paths: ${readablePaths()}.`;
      const res = await ctx.get(bare, query);
      if (res.status < 200 || res.status >= 300) throw new Error(apiError(res));
      const json = JSON.stringify(withoutSecrets(res.body));
      return json.length > READ_LIMIT ? `${json.slice(0, READ_LIMIT)}… (cut short; read a smaller part, e.g. with limit)` : json;
    },
  },
  {
    name: 'propose_changes',
    description: `Make changes in the workspace (entities, fields, records, pages, export templates, report emails, visuals, live, permissions, members, settings). Read api_reference for the area first.
The person sees the changes and applies them or not; nothing changes before that, so don't ask for permission in text. Put all the changes one task needs into one proposal, in order (at most ${MAX_CHANGES}).
Later changes can use what earlier ones make, worked out when they run: <<1.entityId>> is a value from change 1's reply (dots go deeper); <<entity:name>> an entity's id; <<field:entity.field>> a field's id; <<version:entity>> the entity's current version. A starter object ({"$starter":"page",…} or {"$starter":"excel",…}, see the references) builds a whole page draft or Excel layout.
Returns what happened to each change.`,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'What the changes do, in a few words, e.g. "Machines register with a page and an Excel report"' },
        changes: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_CHANGES,
          items: {
            type: 'object',
            properties: {
              method: { type: 'string', enum: WRITE_METHODS },
              path: { type: 'string', description: 'Starts after /api, e.g. /schema/entities or /pages/<<2.id>>/publish' },
              body: { description: 'The JSON body as the reference describes it; leave out when there is none' },
              summary: { type: 'string', description: 'Plain words for the person, e.g. "Machines entity with 6 fields: name, type, line, …"' },
            },
            required: ['method', 'path', 'summary'],
            additionalProperties: false,
          },
        },
      },
      required: ['title', 'changes'],
      additionalProperties: false,
    },
    describe: (a) => `Preparing changes: ${a.title ?? ''}`,
    run: async (a, ctx) => {
      if (!ctx.propose) return 'Changes are not possible here.';
      const problems = checkChanges(a.changes);
      if (problems.length) return `Not shown to the person yet. Fix these and propose again:\n${problems.join('\n')}`;
      const changes: PlannedChange[] = (a.changes as any[]).map((c) => ({
        method: String(c.method).toUpperCase() as ApiMethod,
        path: String(c.path),
        ...(c.body === undefined ? {} : { body: c.body }),
        summary: String(c.summary).trim(),
      }));
      return ctx.propose(String(a.title || 'Changes').slice(0, 200), changes);
    },
  },
];
