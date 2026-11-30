/**
 * The parts of the app's API the assistant may use, by area. Anything not listed here is out of
 * reach: signing in, platform settings, the assistant's own settings, deleting or replacing the
 * whole workspace, secret tokens and email passwords, and publishing to other workspaces.
 *
 * Reading (GET) runs straight away; every change is first shown to the person, who applies it.
 * Either way the request runs as the person asking, so the API's own permission checks apply.
 */
import { z, type ZodTypeAny } from 'zod';
import {
  AddFieldInputSchema,
  AddRelationInputSchema,
  CreateEntityInputSchema,
  LiveAgentInputSchema,
  LiveConnectionInputSchema,
  LiveRuleInputSchema,
  ReportScheduleInputSchema,
  SetUniqueRulesInputSchema,
  UpdateEntityInputSchema,
  UpdateFieldInputSchema,
  VisualInputSchema,
  WorkspaceDateSettingsSchema,
  WorkspaceThemeConfigSchema,
} from '@config-platform/schema';
import { PageCreateBodySchema, PageUpdateBodySchema, ExportTemplateCreateBodySchema, ExportTemplateUpdateBodySchema, VisualUpdateBodySchema } from './api-bodies.js';
import { shapeAttrProblems } from './visual-shapes.js';
import { pageDraftProblems } from './page-blocks.js';

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const API_AREAS = {
  entities: 'Data entities (tables), their fields, links between them and duplicate rules',
  records: 'Records (rows) of an entity: read, add, change, delete',
  pages: 'Pages (screens), their navigation folders, and publishing',
  'export-templates': 'Export templates: Excel/CSV/PDF reports, simple tables or designed layouts',
  'report-schedules': 'Report emails: send an export template on a timetable',
  visuals: 'Visuals: drawings and symbols, animated by live data',
  live: 'Live connections (machines and systems), their tags, live rules, edge agents',
  permissions: 'What each role may do with each entity and field',
  members: 'People in the workspace: invite, change role, remove',
  workspace: 'Workspace settings: dates and time zone, theme (colours, layout)',
  library: 'Ready-made solutions and the shared library: install into this workspace',
} as const;

export type ApiArea = keyof typeof API_AREAS;
export const API_AREA_NAMES = Object.keys(API_AREAS) as ApiArea[];

export interface ApiRoute {
  method: ApiMethod;
  /** As the API defines it, e.g. /schema/entities/:id/fields */
  path: string;
  area: ApiArea;
  /** What it does, as the person sees it on a proposal ("Add a field") */
  does: string;
  /** The request body; checked before the person is asked to apply a change */
  body?: ZodTypeAny;
  /** Anything the body schema can't say */
  note?: string;
  /** Deletes something or takes away access (DELETE always does) */
  danger?: boolean;
  /** Mistakes the body schema lets through; also run on bodies that wait for earlier changes */
  check?: (body: unknown) => string[];
}

/** A visual's shapes may only use the attributes their kind has */
const drawingProblems = (body: unknown) => shapeAttrProblems((body as { definition?: { nodes?: unknown } } | null)?.definition?.nodes);

const omit = <T extends z.AnyZodObject>(schema: T, keys: string[]) =>
  schema.omit(Object.fromEntries(keys.map((k) => [k, true])) as any);

const version = z.object({ expectedVersion: z.number().int() });
const entityPermission = z.object({
  canRead: z.boolean(),
  canCreate: z.boolean(),
  canUpdate: z.boolean(),
  canDelete: z.boolean(),
  canExport: z.boolean().optional(),
});
/** Roles whose rights can be limited (owner and admin always have every right) */
const ROLES = 'builder, editor or viewer';

export const API_ROUTES: ApiRoute[] = [
  // ── Entities ──
  { method: 'GET', path: '/schema/entities', area: 'entities', does: 'List the entities with their fields (ids, names, types, config) and version' },
  { method: 'GET', path: '/schema/erd', area: 'entities', does: 'The entities and the links between them' },
  { method: 'GET', path: '/schema/migrations', area: 'entities', does: 'The history of changes to the entities' },
  {
    method: 'POST', path: '/schema/entities', area: 'entities', does: 'Create an entity', body: CreateEntityInputSchema,
    note: 'Give all its fields here at once. Names are lowercase_with_underscores; labels are what people see. Every entity also gets id, created_at and updated_at by itself. For a reference (link) field set config.targetEntityId. Returns { entityId, entity, … }; the top-level version is a workspace counter, so use <<version:name>> for the version of the entity in later changes.',
  },
  { method: 'PUT', path: '/schema/entities/:id', area: 'entities', does: 'Rename an entity or change its icon or display field', body: omit(UpdateEntityInputSchema, ['entityId']) },
  { method: 'DELETE', path: '/schema/entities/:id', area: 'entities', does: 'Delete an entity and all its records', body: version },
  { method: 'POST', path: '/schema/entities/:id/fields', area: 'entities', does: 'Add a field', body: omit(AddFieldInputSchema, ['entityId']), note: "expectedVersion is the entity's current version; every change to an entity raises it by one." },
  { method: 'PUT', path: '/schema/entities/:id/fields/:fieldId', area: 'entities', does: 'Change a field', body: omit(UpdateFieldInputSchema, ['entityId', 'fieldId']) },
  { method: 'DELETE', path: '/schema/entities/:id/fields/:fieldId', area: 'entities', does: "Delete a field and its data", body: version },
  { method: 'PUT', path: '/schema/entities/:id/fields/reorder', area: 'entities', does: 'Put the fields in a new order', body: z.object({ fieldIds: z.array(z.string()).min(1) }) },
  { method: 'PUT', path: '/schema/entities/:id/unique-rules', area: 'entities', does: 'Set the duplicate rules', body: omit(SetUniqueRulesInputSchema, ['entityId']), note: 'Send the complete list of rules; fields are field ids.' },
  { method: 'POST', path: '/schema/relations', area: 'entities', does: 'Link two entities', body: AddRelationInputSchema },

  // ── Records ──
  {
    method: 'GET', path: '/entities/:entityId/records', area: 'records', does: 'Find records',
    note: 'Query: limit (max 100), cursor (the nextCursor of the previous reply; offset is ignored), sort=field or -field, filter[field][op]=value (ops eq neq gt gte lt lte contains in isNull), count=true for the total.',
  },
  { method: 'GET', path: '/entities/:entityId/records/:id', area: 'records', does: 'Read one record' },
  { method: 'GET', path: '/entities/:entityId/aggregate', area: 'records', does: 'Count or total records', note: 'Query: op=count|sum|avg|min|max, field, groupBy, and filters as for records.' },
  { method: 'POST', path: '/entities/:entityId/records', area: 'records', does: 'Add a record', body: z.record(z.unknown()), note: 'Body: { fieldName: value, … }. Dates as YYYY-MM-DD, a reference field takes the linked record id. Calculated fields are left out.' },
  { method: 'PATCH', path: '/entities/:entityId/records/:id', area: 'records', does: 'Change a record', body: z.record(z.unknown()), note: 'Body: only the fields to change.' },
  { method: 'DELETE', path: '/entities/:entityId/records/:id', area: 'records', does: 'Delete a record' },

  // ── Pages ──
  { method: 'GET', path: '/pages', area: 'pages', does: 'List the pages' },
  { method: 'GET', path: '/pages/:id', area: 'pages', does: "Read a page with its draft definition and version" },
  { method: 'GET', path: '/pages/navigation', area: 'pages', does: 'The navigation: folders and the pages in them' },
  {
    method: 'POST', path: '/pages', area: 'pages', does: 'Create a page', body: PageCreateBodySchema,
    check: pageDraftProblems,
    note: 'Prefer a starter for the draft (see "Starters") and adjust it. A new page is a draft until it is published. With folderId, give the route "/<folder-slug>/<page-slug>" yourself.',
  },
  { method: 'PUT', path: '/pages/:id', area: 'pages', does: "Change a page's draft", body: PageUpdateBodySchema, check: pageDraftProblems, note: 'Send the complete draft (read it first and change what is needed) with expectedVersion = the page version you read.' },
  { method: 'PUT', path: '/pages/:id/settings', area: 'pages', does: "Change a page's name, address, folder, width, icon or hidden flag", body: z.object({ name: z.string().optional(), slug: z.string().optional(), folderId: z.string().nullable().optional(), width: z.enum(['theme', 'full']).optional(), icon: z.string().nullable().optional(), hidden: z.boolean().optional() }) },
  { method: 'POST', path: '/pages/:id/publish', area: 'pages', does: 'Publish a page (people see the draft from now on)' },
  { method: 'DELETE', path: '/pages/:id', area: 'pages', does: 'Delete a page' },
  { method: 'PUT', path: '/pages/:id/navigation', area: 'pages', does: 'Move a page into a folder', body: z.object({ folderId: z.string().nullable() }) },
  { method: 'POST', path: '/pages/navigation/folders', area: 'pages', does: 'Create a navigation folder', body: z.object({ name: z.string().min(1), parentId: z.string().nullable().optional(), icon: z.string().nullable().optional() }) },
  { method: 'PUT', path: '/pages/navigation/folders/:id', area: 'pages', does: 'Rename or move a navigation folder', body: z.object({ name: z.string().optional(), parentId: z.string().nullable().optional(), icon: z.string().nullable().optional() }) },
  { method: 'DELETE', path: '/pages/navigation/folders/:id', area: 'pages', does: 'Delete a navigation folder' },

  // ── Export templates ──
  { method: 'GET', path: '/export-templates', area: 'export-templates', does: 'List the export templates' },
  { method: 'GET', path: '/export-templates/:id', area: 'export-templates', does: 'Read an export template with its draft definition' },
  {
    method: 'POST', path: '/export-templates', area: 'export-templates', does: 'Create an export template', body: ExportTemplateCreateBodySchema,
    note: 'Without a draft it becomes a simple table of all fields (Excel or CSV). For a designed Excel layout use an Excel starter (see "Starters").',
  },
  { method: 'PUT', path: '/export-templates/:id', area: 'export-templates', does: "Change an export template's name or draft", body: ExportTemplateUpdateBodySchema, note: 'Send the complete draft.' },
  { method: 'POST', path: '/export-templates/:id/publish', area: 'export-templates', does: 'Publish an export template (downloads and report emails use the published version)' },
  { method: 'POST', path: '/export-templates/:id/duplicate', area: 'export-templates', does: 'Copy an export template' },
  { method: 'DELETE', path: '/export-templates/:id', area: 'export-templates', does: 'Delete an export template' },

  // ── Report schedules ──
  { method: 'GET', path: '/report-schedules', area: 'report-schedules', does: 'List the report emails' },
  { method: 'POST', path: '/report-schedules', area: 'report-schedules', does: 'Create a report email', body: ReportScheduleInputSchema, note: 'Only for published export templates. Emails need an email service set up.' },
  { method: 'PUT', path: '/report-schedules/:id', area: 'report-schedules', does: 'Change a report email', body: ReportScheduleInputSchema },
  { method: 'DELETE', path: '/report-schedules/:id', area: 'report-schedules', does: 'Delete a report email' },
  { method: 'POST', path: '/report-schedules/:id/send-now', area: 'report-schedules', does: 'Send a report email now' },

  // ── Visuals ──
  { method: 'GET', path: '/visuals', area: 'visuals', does: 'List the visuals and symbols' },
  { method: 'GET', path: '/visuals/:id', area: 'visuals', does: 'Read a visual with its definition' },
  { method: 'POST', path: '/visuals', area: 'visuals', does: 'Create a visual or symbol', body: VisualInputSchema, check: drawingProblems },
  {
    method: 'PUT', path: '/visuals/:id', area: 'visuals', does: 'Change a visual or symbol', body: VisualUpdateBodySchema, check: drawingProblems,
    note: 'Send the complete visual (read it first with GET /visuals/:id) and expectedVersion = the version you read; the change is refused without it.',
  },
  { method: 'DELETE', path: '/visuals/:id', area: 'visuals', does: 'Delete a visual or symbol' },

  // ── Live ──
  { method: 'GET', path: '/live/connections', area: 'live', does: 'List the live connections' },
  { method: 'GET', path: '/live/connections/:id/messages', area: 'live', does: 'The latest messages a connection received' },
  { method: 'GET', path: '/live/tags', area: 'live', does: 'All live tags: name, type, unit, label and connection (not their values)' },
  { method: 'GET', path: '/live/rules', area: 'live', does: 'List the live rules' },
  { method: 'GET', path: '/live/rules/:id/runs', area: 'live', does: 'When a live rule last ran and what it did' },
  { method: 'GET', path: '/live/agents', area: 'live', does: 'List the edge agents' },
  {
    method: 'POST', path: '/live/connections', area: 'live', does: 'Create a live connection', body: LiveConnectionInputSchema,
    note: 'Never ask for or set passwords, tokens or keys: people enter those in Studio > Live themselves.',
  },
  { method: 'PUT', path: '/live/connections/:id', area: 'live', does: 'Change a live connection', body: LiveConnectionInputSchema, note: 'Send the whole connection: anything left out is removed (tags, viewRoles, agentId). Leave secret values out; send header names without values to keep them.' },
  { method: 'DELETE', path: '/live/connections/:id', area: 'live', does: 'Delete a live connection' },
  { method: 'POST', path: '/live/rules', area: 'live', does: 'Create a live rule', body: LiveRuleInputSchema },
  { method: 'PUT', path: '/live/rules/:id', area: 'live', does: 'Change a live rule', body: LiveRuleInputSchema },
  { method: 'DELETE', path: '/live/rules/:id', area: 'live', does: 'Delete a live rule' },
  { method: 'POST', path: '/live/agents', area: 'live', does: 'Add an edge agent', body: LiveAgentInputSchema, note: 'Its sign-in token is hidden from the assistant: tell the person to make one in Studio > Live.' },
  { method: 'PUT', path: '/live/agents/:id', area: 'live', does: 'Change an edge agent', body: LiveAgentInputSchema },
  { method: 'DELETE', path: '/live/agents/:id', area: 'live', does: 'Remove an edge agent' },

  // ── Permissions ──
  { method: 'GET', path: '/schema/entities/:entityId/permissions', area: 'permissions', does: "Each role's rights on an entity" },
  { method: 'GET', path: '/schema/entities/:entityId/fields/permissions', area: 'permissions', does: 'Hidden and read-only fields per role' },
  { method: 'PUT', path: '/schema/entities/:entityId/permissions/:role', area: 'permissions', does: "Set a role's rights on an entity", body: entityPermission, note: `:role is ${ROLES}. Rights left out keep their current value. Needs admin or owner.`, danger: true },
  { method: 'PUT', path: '/schema/entities/:entityId/fields/:fieldId/permissions/:role', area: 'permissions', does: 'Hide a field or make it read-only for a role', body: z.object({ hidden: z.boolean(), readOnly: z.boolean() }), note: `:role is ${ROLES}. Needs admin or owner.` },

  // ── Members ──
  { method: 'GET', path: '/members', area: 'members', does: 'List the people in the workspace and their roles' },
  { method: 'POST', path: '/auth/invite', area: 'members', does: 'Invite someone by email', body: z.object({ email: z.string().email(), role: z.enum(['admin', 'builder', 'editor', 'viewer']) }), note: 'Sends them an email. Needs admin or owner.' },
  { method: 'PATCH', path: '/members/:userId/role', area: 'members', does: "Change someone's role", body: z.object({ role: z.enum(['owner', 'admin', 'builder', 'editor', 'viewer']) }), danger: true },
  { method: 'DELETE', path: '/members/:userId', area: 'members', does: 'Remove someone from the workspace' },

  // ── Workspace ──
  { method: 'GET', path: '/workspace/date-settings', area: 'workspace', does: 'Date settings and time zone' },
  { method: 'PUT', path: '/workspace/date-settings', area: 'workspace', does: 'Change the date settings and time zone', body: WorkspaceDateSettingsSchema, note: 'Send all four settings: anything left out goes back to its default (the time zone to UTC).' },
  { method: 'GET', path: '/workspace/theme', area: 'workspace', does: 'The theme (colours, layout)' },
  { method: 'PATCH', path: '/workspace/theme', area: 'workspace', does: 'Change the theme', body: WorkspaceThemeConfigSchema, note: 'Send the whole themeConfig from GET /workspace/theme with your change: anything left out is reset.' },
  { method: 'GET', path: '/workspace/usage', area: 'workspace', does: 'How much the workspace uses (records, pages…) and its limits' },
  { method: 'GET', path: '/audit-logs', area: 'workspace', does: 'Who changed what, and when', note: 'Query: limit, offset, action, entityType.' },

  // ── Library ──
  { method: 'GET', path: '/solution-templates', area: 'library', does: 'Ready-made solutions (entities, pages and sample data) that can be installed' },
  { method: 'POST', path: '/solution-templates/:id/install', area: 'library', does: 'Install a ready-made solution', note: 'Body { "sampleData": false } installs it without sample data.' },
  { method: 'GET', path: '/shared', area: 'library', does: "The shared library: frozen releases of this workspace's own symbols, templates and solutions", note: 'Without ?kind= it lists only symbols; use ?kind=page-template, export-template or solution.' },
  { method: 'GET', path: '/shared/:id', area: 'library', does: 'Read one item of the shared library' },
  { method: 'GET', path: '/shared/:id/install-plan', area: 'library', does: 'What installing a shared solution would create' },
  { method: 'POST', path: '/shared/:id/install', area: 'library', does: 'Install a shared solution' },
  { method: 'POST', path: '/shared/:id/use', area: 'library', does: 'Use a shared template in this workspace' },
];

const patterns = API_ROUTES.map((route) => ({
  route,
  regex: new RegExp(`^${route.path.replace(/:[A-Za-z]+/g, '[^/?#]+')}$`),
  // Fixed paths win over ones with :params (/pages/navigation before /pages/:id)
  params: (route.path.match(/:/g) ?? []).length,
}));

/** The catalog entry for a request, or null when the assistant may not make it */
export function findRoute(method: string, path: string): ApiRoute | null {
  const bare = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (bare.includes('..')) return null;
  const hits = patterns.filter((p) => p.route.method === method.toUpperCase() && p.regex.test(bare));
  hits.sort((a, b) => a.params - b.params);
  return hits[0]?.route ?? null;
}

export const isDanger = (route: ApiRoute) => route.danger ?? route.method === 'DELETE';
