/**
 * What the assistant reads before it builds something in an area: the routes, the exact request
 * bodies (JSON Schema made from the same zod schemas the server checks with, so it can't fall
 * behind), and for pages and export templates the blocks, actions, starters and an example.
 */
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ZodTypeAny } from 'zod';
import {
  createTemplatePage,
  ExportTemplateDefinitionSchema,
  PageDefinitionSchema,
  GRID_STARTER_TEMPLATES,
  VisualDefinitionSchema,
  type ErdTable,
} from '@config-platform/schema';
import { API_AREAS, API_ROUTES, type ApiArea } from './api-catalog.js';
import { BLOCK_PROPS } from './page-blocks.js';
import { handbookFor } from './handbook/index.js';

/** Enums this long are the icon names: listed by find_icons instead of in every schema */
const LONG_ENUM = 200;

function tidy(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(tidy);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === '$schema' || (key === 'additionalProperties' && value === false)) continue;
    if (key === 'enum' && Array.isArray(value) && value.length > LONG_ENUM) {
      out.description = 'An icon name (look them up with find_icons)';
      continue;
    }
    out[key] = tidy(value);
  }
  return out;
}

/** A zod schema as compact JSON Schema text */
export function schemaText(schema: ZodTypeAny): string {
  return JSON.stringify(tidy(zodToJsonSchema(schema, { target: 'jsonSchema7', $refStrategy: 'root' })));
}

/** Big parts several bodies share: described once per area and referred to by name */
const SHARED: Record<string, ZodTypeAny> = {
  PageDraft: PageDefinitionSchema,
  ExportDraft: ExportTemplateDefinitionSchema,
  VisualDrawing: VisualDefinitionSchema,
};

/** A body as JSON Schema text, with the shared parts it uses taken out into `definitions` */
function bodyText(schema: ZodTypeAny, definitions: Record<string, unknown>): string {
  const json = zodToJsonSchema(schema, { target: 'jsonSchema7', $refStrategy: 'root', definitions: SHARED }) as Record<string, unknown>;
  const all = (json.definitions ?? {}) as Record<string, unknown>;
  delete json.definitions;
  const text = JSON.stringify(tidy(json));
  // Every shared part comes out each time; keep only the ones this body uses
  for (const name of Object.keys(all)) if (text.includes(`#/definitions/${name}`)) definitions[name] = all[name];
  return text;
}


const EXAMPLE_ENTITY: ErdTable = {
  id: 't_example',
  name: 'tasks',
  label: 'Tasks',
  physicalTableName: 'tasks',
  version: 1,
  columns: [
    { id: 'id', name: 'id', label: 'ID', physicalColumnName: 'id', type: 'text', required: true, unique: true, isPrimary: true, position: 0, isForeignKey: false, config: {} },
    { id: 'c_title', name: 'title', label: 'Title', physicalColumnName: 'c_title', type: 'text', required: true, unique: false, isPrimary: false, position: 1, isForeignKey: false, config: {} },
    { id: 'c_status', name: 'status', label: 'Status', physicalColumnName: 'c_status', type: 'select', required: false, unique: false, isPrimary: false, position: 2, isForeignKey: false, config: {} },
    { id: 'c_due', name: 'due', label: 'Due', physicalColumnName: 'c_due', type: 'date', required: false, unique: false, isPrimary: false, position: 3, isForeignKey: false, config: {} },
  ],
};

/** Generated parts of each area's reference (lists and examples from the code) */
const GENERATED: Partial<Record<ApiArea, () => string>> = {
  pages: () => `Blocks and their props (JSON Schema). A block is { id (unique in the page), type, props, children?, visibleIf? }; actions are lists of { type, params, if? }:
${Object.entries(BLOCK_PROPS)
  .map(([type, schema]) => `- ${type}: ${schemaText(schema)}`)
  .join('\n')}

Page starters (best for a page about one entity; adjust the result as needed). In a change's body, put a starter where the draft goes:
{ "$starter": "page", "template": "CRUD list" | "Master/Detail" | "Dashboard", "entity": "<entity name>", "route": "/address", "title"?: "Heading", "columns"?: ["field names for the table"], "sort"?: { "field": "<field name>", "order": "asc"|"desc" } }
The server builds the full draft when the change runs, so it works for an entity created earlier in the same proposal.

Example: the "CRUD list" starter for an entity "tasks" (title, status, due) gives this draft:
${JSON.stringify(createTemplatePage('CRUD list', 'p_example', '/tasks', EXAMPLE_ENTITY))}`,
  'export-templates': () => `Excel starters build a complete, well-designed grid layout from an entity's fields. In a change's body, put a starter where the draft goes:
{ "$starter": "excel", "kind": ${GRID_STARTER_TEMPLATES.map((s) => `"${s.id}"`).join(' | ')}, "entity": "<entity name>" }
${GRID_STARTER_TEMPLATES.map((s) => `- ${s.id} (${s.name}): ${s.description}`).join('\n')}`,
};

const cache = new Map<ApiArea, string>();

/** The reference for one area (built once) */
export function referenceFor(area: ApiArea): string {
  const cached = cache.get(area);
  if (cached) return cached;
  const definitions: Record<string, unknown> = {};
  /** Body text → the route that showed it first, so a repeated body is named instead */
  const shown = new Map<string, string>();
  const routes = API_ROUTES.filter((r) => r.area === area).map((r) => {
    let body = '';
    if (r.body) {
      const text = bodyText(r.body, definitions);
      const first = shown.get(text);
      body = '  Body: ' + (first ? 'same as ' + first : text);
      if (!first) shown.set(text, `${r.method} ${r.path}`);
    }
    return [`${r.method} ${r.path} — ${r.does}`, body, r.note ? `  Note: ${r.note}` : ''].filter(Boolean).join('\n');
  });
  const shared = Object.entries(definitions).map(([name, schema]) => `${name}: ${JSON.stringify(tidy(schema))}`);
  const text = [
    `Area "${area}": ${API_AREAS[area]}.`,
    'Paths start after /api; ":name" parts are ids. Bodies are JSON, described in JSON Schema.',
    routes.join('\n'),
    shared.length ? `Definitions the bodies refer to ("#/definitions/<name>"):\n${shared.join('\n')}` : '',
    GENERATED[area]?.() ?? '',
    handbookFor(area),
  ]
    .filter(Boolean)
    .join('\n\n');
  cache.set(area, text);
  return text;
}
