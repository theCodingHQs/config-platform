/**
 * The assistant's hands: the actions it uses to look things up (the building actions are in
 * change-tools.ts). Every action goes through the same API the Studio screens use, signed in as
 * the person asking, so it sees exactly what they may see (hidden fields stay hidden, pages
 * outside their roles stay out of reach).
 */
import type { ErdTable } from '@config-platform/schema';
import type { BrainImage, BrainTool, JsonSchemaObject } from './brain.js';
import { MANUAL_TOPIC_NAMES, readManual } from './app-manual.js';
import { compactJson } from './compact.js';
import type { Propose } from './proposal-flow.js';
import type { Preview } from './preview-flow.js';

/** A GET request to the app's own API as the person asking (`path` starts after /api) */
export type ApiGet = (path: string, query?: Record<string, string>) => Promise<{ status: number; body: any }>;

export interface ToolContext {
  get: ApiGet;
  /** The entities, read once per question (and again after changes are applied) */
  entities(): Promise<ErdTable[]>;
  /** Shows changes to the person and applies them if they say so; says what happened */
  propose?: Propose;
  /** Has the person's browser draw a visual and returns the picture */
  preview?: Preview;
}

/** What an action hands back: text, and sometimes pictures for the brain to look at */
export interface ToolOutput {
  text: string;
  images?: BrainImage[];
}

export interface AssistantTool extends BrainTool {
  /** The progress line shown while it runs, e.g. "Counting Orders" */
  describe(args: Record<string, any>): string;
  run(args: Record<string, any>, ctx: ToolContext): Promise<string | ToolOutput>;
  /** Longest result passed back to the brain (default 8,000 characters) */
  maxResultChars?: number;
}

const object = (properties: Record<string, unknown>, required: string[] = []): JsonSchemaObject => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

const FILTERS = {
  type: 'array',
  description: 'Conditions every record must meet, e.g. [{"field":"status","op":"eq","value":"Open"}]. Dates as YYYY-MM-DD.',
  items: object(
    {
      field: { type: 'string', description: 'Field name' },
      op: { type: 'string', enum: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'in', 'isNull'] },
      value: { description: 'The value to compare with (a list joined by commas for "in", true/false for "isNull")' },
    },
    ['field', 'op']
  ),
};

/** Throws a readable message for the brain when the API said no */
function ok(res: { status: number; body: any }, what: string): any {
  if (res.status >= 200 && res.status < 300) return res.body;
  const message = res.body?.message || res.body?.error || `error ${res.status}`;
  if (res.status === 403) throw new Error(`Not allowed for this person (${what}): ${typeof message === 'string' ? message : 'no permission'}`);
  if (res.status === 404) throw new Error(`Not found: ${what}`);
  throw new Error(`${what} failed: ${typeof message === 'string' ? message : JSON.stringify(message).slice(0, 300)}`);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
/** "orders" and "order", "categories" and "category", "boxes" and "box" match each other */
const singular = (s: string) => s.replace(/ies$/, 'y').replace(/(s|x|ch|sh)es$/, '$1').replace(/s$/, '');

/** An entity by its name or label, ignoring case and singular/plural */
export async function findEntity(ctx: ToolContext, nameOrLabel: unknown): Promise<ErdTable> {
  const wanted = norm(typeof nameOrLabel === 'string' ? nameOrLabel : '');
  const entities = await ctx.entities();
  const matches = (e: ErdTable, n: (s: string) => string) => n(norm(e.name)) === n(wanted) || n(norm(e.label)) === n(wanted);
  const found =
    entities.find((e) => e.id === nameOrLabel) ?? entities.find((e) => matches(e, (s) => s)) ?? entities.find((e) => matches(e, singular));
  if (!found) throw new Error(`No entity "${wanted}". Entities: ${entities.map((e) => e.name).join(', ') || 'none yet'}.`);
  return found;
}

/** Filter list → the API's filter[field][op]=value parameters */
export function filterQuery(filters: unknown): Record<string, string> {
  const query: Record<string, string> = {};
  if (!Array.isArray(filters)) return query;
  for (const f of filters.slice(0, 10)) {
    if (!f || typeof f !== 'object' || !f.field) continue;
    const value = Array.isArray(f.value) ? f.value.join(',') : f.value;
    query[`filter[${f.field}][${f.op || 'eq'}]`] = String(value ?? '');
  }
  return query;
}

function describeFields(entity: ErdTable, all: ErdTable[]): string[] {
  return (entity.fields ?? entity.columns)
    .filter((c) => !c.isPrimary)
    .map((c) => {
      const config = (c.config ?? {}) as Record<string, any>;
      const bits: string[] = [c.type];
      if (c.required) bits.push('required');
      if (config.formula) bits.push(`calculated: ${config.formula}`);
      if (Array.isArray(config.options) && config.options.length) {
        bits.push(`options: ${config.options.slice(0, 12).map((o: any) => (typeof o === 'string' ? o : o?.label ?? o?.value)).join(' | ')}`);
      }
      const target = c.references?.entityId ?? config.targetEntityId;
      if (c.type === 'reference' || target) bits.push(`links to ${all.find((e) => e.id === target)?.name ?? 'another entity'}`);
      return `${c.name}${c.label && c.label !== c.name ? ` "${c.label}"` : ''} (${bits.join(', ')})`;
    });
}

const OP_WORDS: Record<string, string> = { count: 'Number of records', sum: 'Total', avg: 'Average', min: 'Smallest', max: 'Largest' };
const FILTER_WORDS: Record<string, string> = { eq: '=', neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤', contains: 'contains', in: 'is one of', isNull: 'is empty:' };
const number = (v: unknown) => (typeof v === 'number' ? Number(v.toFixed(4)).toLocaleString('en-US') : 'none');

/**
 * An aggregate result as plain sentences, with the groups' total worked out here: small models
 * copy numbers well but add them up badly.
 */
export function summaryText(
  entity: string,
  op: string,
  query: Record<string, string>,
  result: { value?: number | null; groups?: Array<{ key: unknown; value: number | null }>; groupsTruncated?: boolean }
): string {
  const what = `${OP_WORDS[op] ?? op}${query.field ? ` of ${query.field}` : ''} in ${entity}`;
  const filters = Object.entries(query).flatMap(([key, value]) => {
    const match = /^filter\[(.+)\]\[(.+)\]$/.exec(key);
    return match ? [`${match[1]} ${FILTER_WORDS[match[2]] ?? match[2]} ${value}`] : [];
  });
  const where = filters.length ? ` where ${filters.join(' and ')}` : '';
  if (!result.groups) return `${what}${where}: ${number(result.value ?? null)}.`;
  const lines = result.groups.map((g) => `- ${g.key === null || g.key === undefined || g.key === '' ? '(empty)' : String(g.key)}: ${number(g.value)}`);
  const values = result.groups.map((g) => g.value ?? 0);
  const together =
    op === 'count' || op === 'sum'
      ? `\nAll groups together: ${number(values.reduce((s, v) => s + v, 0))}.`
      : '';
  const more = result.groupsTruncated ? `\n(Only the first ${result.groups.length} groups are shown.)` : '';
  return `${what}${where}, by ${query.groupBy}:\n${lines.join('\n')}${together}${more}`;
}

/** "1,000 records", or why there is no number (the person may not read that entity) */
async function recordCount(ctx: ToolContext, entityId: string): Promise<string> {
  const res = await ctx.get(`/entities/${entityId}/aggregate`, { op: 'count' });
  if (res.status !== 200 || typeof res.body?.value !== 'number') return 'record count not available';
  return `${number(res.body.value)} ${res.body.value === 1 ? 'record' : 'records'}`;
}

function byNameOrId<T extends { id: string; name?: string }>(items: T[], wanted: unknown, what: string): T {
  const w = norm(typeof wanted === 'string' ? wanted : '');
  const found = w
    ? (items.find((i) => i.id === wanted) ?? items.find((i) => norm(i.name ?? '') === w) ?? items.find((i) => norm(i.name ?? '').includes(w)))
    : undefined;
  if (!found) throw new Error(`No ${what} "${w}". There are: ${items.map((i) => i.name).join(', ') || 'none'}.`);
  return found;
}

export const ASSISTANT_TOOLS: AssistantTool[] = [
  {
    name: 'read_manual',
    description: 'Read how part of this app works: the steps in Studio, then how it really behaves and its traps. Use it for any "how do I…" or "why does…" question before answering.',
    parameters: object({ topic: { type: 'string', enum: MANUAL_TOPIC_NAMES } }, ['topic']),
    // The steps plus the handbook chapters behind them
    maxResultChars: 60_000,
    describe: (a) => `Reading the manual: ${a.topic}`,
    run: async (a) => readManual(String(a.topic)),
  },
  {
    name: 'list_entities',
    description:
      "List this workspace's data entities (tables) with how many records each has and their field names and types. Use it first for any question about the data. Give \"entity\" to get one entity's full details (labels, options, formulas, links).",
    parameters: object({ entity: { type: 'string', description: 'Entity name, for its full details' } }),
    describe: (a) => (a.entity ? `Looking at the entity ${a.entity}` : 'Looking at the data entities'),
    run: async (a, ctx) => {
      const entities = await ctx.entities();
      if (!entities.length) return 'This workspace has no entities yet.';
      if (a.entity) {
        const e = await findEntity(ctx, a.entity);
        return `${e.name}${e.label !== e.name ? ` "${e.label}"` : ''}: ${describeFields(e, entities).join('; ')}`;
      }
      // Short on purpose: names and types are enough to count, total and filter. The record counts
      // are read here, all at once, so "how many records does each have" needs no more actions.
      const counts = await Promise.all(entities.map((e) => recordCount(ctx, e.id)));
      return entities
        .map((e, i) => `${e.name} (${counts[i]}): ${(e.fields ?? e.columns).filter((c) => !c.isPrimary).map((c) => `${c.name} (${c.type})`).join(', ')}`)
        .join('\n');
    },
  },
  {
    name: 'summarize_records',
    description:
      'Count or total the records of an entity, optionally per group and with filters. Use it for any "how many", "total", "average" or "per …" question; never guess numbers.',
    parameters: object(
      {
        entity: { type: 'string', description: 'Entity name' },
        op: { type: 'string', enum: ['count', 'sum', 'avg', 'min', 'max'] },
        field: { type: 'string', description: 'Number field to total (not needed for count)' },
        groupBy: { type: 'string', description: 'Field to group by, e.g. status' },
        filters: FILTERS,
      },
      ['entity', 'op']
    ),
    describe: (a) => `${a.op === 'count' ? 'Counting' : 'Totalling'} ${a.entity}${a.groupBy ? ` by ${a.groupBy}` : ''}`,
    run: async (a, ctx) => {
      const entity = await findEntity(ctx, a.entity);
      const op = String(a.op || 'count');
      const query: Record<string, string> = { op, ...filterQuery(a.filters) };
      if (a.field && op !== 'count') query.field = String(a.field);
      if (a.groupBy) query.groupBy = String(a.groupBy);
      const result = ok(await ctx.get(`/entities/${entity.id}/aggregate`, query), `summarizing ${entity.name}`);
      return summaryText(entity.name, op, query, result);
    },
  },
  {
    name: 'find_records',
    description: 'Fetch some records of an entity to look at them (at most 20). Use summarize_records for counts and totals.',
    parameters: object(
      {
        entity: { type: 'string', description: 'Entity name' },
        filters: FILTERS,
        sort: { type: 'string', description: 'Field to sort by; start with - for newest/largest first, e.g. -created_at' },
        limit: { type: 'number', description: 'How many (1–20, default 10)' },
      },
      ['entity']
    ),
    describe: (a) => `Looking at ${a.entity} records`,
    run: async (a, ctx) => {
      const entity = await findEntity(ctx, a.entity);
      const limit = Math.min(Math.max(Math.round(Number(a.limit) || 10), 1), 20);
      const query: Record<string, string> = { limit: String(limit), count: 'true', ...filterQuery(a.filters) };
      if (a.sort) query.sort = String(a.sort);
      const result = ok(await ctx.get(`/entities/${entity.id}/records`, query), `reading ${entity.name}`);
      const records = (result.data ?? []).map((r: Record<string, unknown>) => {
        const { id: _id, ...rest } = r;
        return rest;
      });
      return compactJson({ entity: entity.name, total: result.total, shown: records.length, records }, 6000, { text: 120 });
    },
  },
  {
    name: 'list_pages',
    description: 'List the pages (screens), or describe one page when "page" is given.',
    parameters: object({ page: { type: 'string', description: 'Page name, to describe that page' } }),
    describe: (a) => (a.page ? `Looking at page ${a.page}` : 'Looking at the pages'),
    run: async (a, ctx) => {
      const pages = ok(await ctx.get('/pages'), 'listing pages') as Array<{ id: string; name: string; hasDraft?: boolean; hasPublished?: boolean }>;
      if (!a.page) {
        return pages.map((p) => `${p.name} (${p.hasPublished ? 'published' : 'not published yet'})`).join('\n') || 'No pages yet.';
      }
      const page = ok(await ctx.get(`/pages/${byNameOrId(pages, a.page, 'page').id}`), `reading page ${a.page}`);
      return compactJson({ name: page.name, published: Boolean(page.published), draft: page.draft }, 6000, { depth: 7, text: 160 });
    },
  },
  {
    name: 'list_export_templates',
    description: 'List the export templates (Excel/CSV/PDF reports), or describe one when "template" is given.',
    parameters: object({ template: { type: 'string', description: 'Template name, to describe that template' } }),
    describe: (a) => (a.template ? `Looking at export template ${a.template}` : 'Looking at the export templates'),
    run: async (a, ctx) => {
      const templates = ok(await ctx.get('/export-templates'), 'listing export templates') as Array<{ id: string; name: string; entityId?: string; format?: string }>;
      const entities = await ctx.entities();
      const entityName = (id?: string) => entities.find((e) => e.id === id)?.name;
      if (!a.template) {
        return templates.map((t) => `${t.name}${t.format ? ` (${t.format})` : ''}${entityName(t.entityId) ? ` from ${entityName(t.entityId)}` : ''}`).join('\n') || 'No export templates yet.';
      }
      const template = ok(await ctx.get(`/export-templates/${byNameOrId(templates, a.template, 'export template').id}`), `reading ${a.template}`);
      return compactJson({ ...template, entity: entityName(template.entityId) }, 6000, { depth: 6, text: 160 });
    },
  },
  {
    name: 'list_visuals',
    description: 'List the Visuals drawings and symbols.',
    parameters: object({}),
    describe: () => 'Looking at the Visuals',
    run: async (_a, ctx) => {
      const visuals = ok(await ctx.get('/visuals'), 'listing visuals') as Array<{ name: string; kind?: string; description?: string }>;
      return visuals.map((v) => `${v.name}${v.kind ? ` (${v.kind})` : ''}${v.description ? `: ${v.description}` : ''}`).join('\n') || 'No visuals yet.';
    },
  },
  {
    name: 'list_live',
    description: 'List the live connections (machines and systems sending data) and the tags each one provides.',
    parameters: object({}),
    describe: () => 'Looking at the live connections',
    run: async (_a, ctx) => {
      const [connections, tags] = await Promise.all([ctx.get('/live/connections'), ctx.get('/live/tags')]);
      const tagList = ok(tags, 'listing live tags') as Array<{ tag: string; type?: string; unit?: string; label?: string; connectionId: string }>;
      const lines = (ok(connections, 'listing live connections') as Array<{ id: string; name: string; kind: string; enabled?: boolean }>).map((c) => {
        const own = tagList.filter((t) => t.connectionId === c.id);
        const shown = own.slice(0, 30).map((t) => `${t.tag}${t.unit ? ` (${t.unit})` : ''}`);
        return `${c.name} (${c.kind}${c.enabled === false ? ', switched off' : ''}): ${shown.join(', ') || 'no tags'}${own.length > 30 ? ` …and ${own.length - 30} more` : ''}`;
      });
      return lines.join('\n') || 'No live connections yet.';
    },
  },
  {
    name: 'get_permissions',
    description: 'What each role may do with one entity (read, create, update, delete, export).',
    parameters: object({ entity: { type: 'string', description: 'Entity name' } }, ['entity']),
    describe: (a) => `Checking permissions for ${a.entity}`,
    run: async (a, ctx) => {
      const entity = await findEntity(ctx, a.entity);
      const res = await ctx.get(`/schema/entities/${entity.id}/permissions`);
      return compactJson({ entity: entity.name, permissions: ok(res, `reading permissions for ${entity.name}`) }, 3000);
    },
  },
];

/** A fresh context for one question: entities are read once and shared by every action */
export function toolContext(get: ApiGet, propose?: Propose, preview?: Preview): ToolContext {
  let entities: Promise<ErdTable[]> | null = null;
  return {
    get,
    ...(preview && { preview }),
    entities: () => (entities ??= get('/schema/entities').then((res) => ok(res, 'listing entities') as ErdTable[])),
    ...(propose && {
      propose: async (title: string, changes: Parameters<Propose>[1]) => {
        const result = await propose(title, changes);
        entities = null; // applied changes may have changed them
        return result;
      },
    }),
  };
}
