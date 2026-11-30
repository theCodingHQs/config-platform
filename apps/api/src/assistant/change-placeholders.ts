/**
 * Later changes in a proposal can use what earlier ones made, worked out when each change runs:
 *   <<1.entityId>>               a value from change 1's reply (dots go deeper: <<2.draft.root.id>>)
 *   <<entity:machines>>          an entity's id, by name or label
 *   <<field:machines.serial_no>> a field's id
 *   <<version:machines>>         an entity's current version (it rises with every change)
 * and a starter object in a body becomes a full page or Excel layout:
 *   { "$starter": "page", "template": "CRUD list", "entity": "machines", "route": "/machines" }
 *   { "$starter": "excel", "kind": "register", "entity": "machines" }
 * ("{{ … }}" is left alone: pages use it for their own values.)
 */
import {
  buildGridStarterTemplate,
  createTemplatePage,
  GRID_STARTER_TEMPLATES,
  type ErdColumn,
  type ErdTable,
  type GridStarterTemplateId,
  type TemplateType,
} from '@config-platform/schema';

export interface ResolveContext {
  /** Replies of the changes made so far: index 0 is change 1 */
  replies: unknown[];
  /** The entities as they are now (after the changes made so far) */
  entities(): Promise<ErdTable[]>;
}

const ONE = String.raw`<<\s*(?:(\d+)\.([\w.]+)|(entity|field|version):([\w .-]+?))\s*>>`;
const WHOLE = new RegExp(`^${ONE}$`);
const ANY = new RegExp(ONE, 'g');
const PAGE_TEMPLATES: TemplateType[] = ['CRUD list', 'Master/Detail', 'Dashboard'];

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, ' ');

export function findEntityIn(entities: ErdTable[], wanted: string): ErdTable {
  const w = norm(wanted);
  const found = entities.find((e) => e.id === wanted) ?? entities.find((e) => norm(e.name) === w || norm(e.label) === w);
  if (!found) throw new Error(`there is no entity "${wanted}" (entities: ${entities.map((e) => e.name).join(', ') || 'none'})`);
  return found;
}

function findField(entity: ErdTable, wanted: string): ErdColumn {
  const w = norm(wanted);
  const fields = entity.fields ?? entity.columns;
  const found = fields.find((f) => f.id === wanted) ?? fields.find((f) => norm(f.name) === w || norm(f.label) === w);
  if (!found) throw new Error(`${entity.name} has no field "${wanted}" (fields: ${fields.map((f) => f.name).join(', ')})`);
  return found;
}

/** Change numbers a value refers to (<<2.id>> → 2), to check they come earlier */
export function referencedChanges(value: unknown): number[] {
  const text = JSON.stringify(value ?? null);
  return [...text.matchAll(ANY)].flatMap((m) => (m[1] ? [Number(m[1])] : []));
}

/** Whether the value is only complete once earlier changes have run */
export function isDeferred(value: unknown): boolean {
  const text = JSON.stringify(value ?? null);
  return new RegExp(ONE).test(text) || text.includes('"$starter"');
}

async function lookUp(match: RegExpMatchArray, ctx: ResolveContext): Promise<unknown> {
  const [, change, path, kind, name] = match;
  if (change) {
    const n = Number(change);
    if (n < 1 || n > ctx.replies.length) throw new Error(`<<${change}.${path}>> refers to a change that hasn't run yet`);
    let value: any = ctx.replies[n - 1];
    for (const key of path.split('.')) value = value == null ? undefined : value[key];
    if (value === undefined) throw new Error(`change ${n}'s reply has no "${path}"`);
    return value;
  }
  const entities = await ctx.entities();
  if (kind === 'entity') return findEntityIn(entities, name).id;
  if (kind === 'version') return findEntityIn(entities, name).version;
  const dot = name.indexOf('.');
  if (dot < 0) throw new Error(`<<field:${name}>> needs entity.field`);
  return findField(findEntityIn(entities, name.slice(0, dot)), name.slice(dot + 1)).id;
}

async function resolveString(text: string, ctx: ResolveContext, inPath: boolean): Promise<unknown> {
  const whole = text.match(WHOLE);
  // A value that is only a placeholder keeps its type (a version stays a number)
  if (whole && !inPath) return lookUp(whole, ctx);
  let out = '';
  let last = 0;
  for (const m of text.matchAll(ANY)) {
    const value = String(await lookUp(m, ctx));
    out += text.slice(last, m.index) + (inPath ? encodeURIComponent(value) : value);
    last = (m.index ?? 0) + m[0].length;
  }
  return out + text.slice(last);
}

async function expandStarter(spec: Record<string, any>, ctx: ResolveContext): Promise<unknown> {
  const entity = findEntityIn(await ctx.entities(), String(spec.entity ?? ''));
  if (spec.$starter === 'excel') {
    const kind = String(spec.kind ?? 'summary') as GridStarterTemplateId;
    if (!GRID_STARTER_TEMPLATES.some((s) => s.id === kind)) throw new Error(`there is no Excel starter "${kind}"`);
    return buildGridStarterTemplate(entity, kind);
  }
  if (spec.$starter === 'page') {
    const template = PAGE_TEMPLATES.find((t) => norm(t) === norm(String(spec.template ?? 'CRUD list')));
    if (!template) throw new Error(`there is no page starter "${spec.template}" (${PAGE_TEMPLATES.join(', ')})`);
    const route = String(spec.route || `/${entity.name}`);
    return createTemplatePage(template, 'new', route.startsWith('/') ? route : `/${route}`, entity, {
      ...(spec.title ? { title: String(spec.title) } : {}),
      ...(Array.isArray(spec.columns) ? { tableColumns: spec.columns.map((c: unknown) => findField(entity, String(c)).id) } : {}),
      ...(spec.sort?.field ? { sort: { fieldId: findField(entity, String(spec.sort.field)).id, order: spec.sort.order === 'asc' ? 'asc' : 'desc' } } : {}),
    });
  }
  throw new Error(`unknown starter "${spec.$starter}" (page or excel)`);
}

/** A change's body (or path, with `inPath`) with its placeholders and starters worked out */
export async function resolveValue(value: unknown, ctx: ResolveContext, inPath = false): Promise<unknown> {
  if (typeof value === 'string') return resolveString(value, ctx, inPath);
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) out.push(await resolveValue(item, ctx));
    return out;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = await resolveValue(item, ctx);
    return typeof out.$starter === 'string' ? expandStarter(out, ctx) : out;
  }
  return value;
}
