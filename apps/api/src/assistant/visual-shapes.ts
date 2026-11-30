/**
 * Visual shapes for the assistant: the attributes each kind reads (from the same lists as the
 * editor), and a check for attributes a shape doesn't have. Drawing ignores those silently, so a
 * guessed SVG name such as cx puts every circle in the corner without any error.
 */
import { LOOK_SPECS, PLACE_SPECS, SHAPE_GEOMETRY, plainSpecs, type PlainShapeKind, type PropSpec } from '@config-platform/schema';

const PLAIN_KINDS = Object.keys(SHAPE_GEOMETRY) as PlainShapeKind[];

/** Where each kind is drawn from, relative to its x, y */
const PLACED: Record<PlainShapeKind, string> = {
  rect: 'drawn from x, y (its top-left corner)',
  ellipse: 'centred on x, y (there is no cx or cy)',
  line: 'points relative to x, y',
  polyline: 'points "x,y x,y …" relative to x, y',
  polygon: 'points "x,y x,y …" relative to x, y',
  path: 'path data relative to x, y',
  text: 'written at x, y',
  image: 'drawn from x, y (its top-left corner)',
};

/** Better names for attributes people bring from plain SVG */
const INSTEAD: Record<string, string> = {
  cx: 'the position is x, y; an ellipse is centred on it',
  cy: 'the position is x, y; an ellipse is centred on it',
  r: 'an ellipse has rx and ry',
  transform: 'use rotate (degrees), scaleX, scaleY and pivot; pivot "anchor" turns around x, y',
  href: 'only an image has a picture link',
};

const describe = (s: PropSpec) => (s.kind === 'select' ? `${s.name} (${s.options.map((o) => o.value).join('|')})` : s.name);
const names = (specs: PropSpec[]) => specs.map(describe).join(', ');

/** The attribute list for the visuals reference */
export function shapeAttrsText(): string {
  return [
    'Shape attributes (anything else is ignored when drawn, so use exactly these names):',
    `- Every shape, group and placed symbol: ${names(PLACE_SPECS)}. rotate is in degrees.`,
    `- Fill and outline (all plain shapes except image, and groups, whose shapes inherit them): ${names(LOOK_SPECS)}.`,
    ...PLAIN_KINDS.map((k) => `- ${k}: ${names(SHAPE_GEOMETRY[k])}; ${PLACED[k]}.`),
    '- group: its children are placed relative to the group\'s x, y.',
    'To turn a part around a point (a needle around its hub): set x, y to that point, draw it from 0, 0, set pivot "anchor" and bind rotate. pivot "center" (the default) turns around the middle of the shape itself.',
  ].join('\n');
}

interface LooseNode {
  id?: unknown;
  kind?: unknown;
  attrs?: unknown;
  bindings?: unknown;
  rules?: unknown;
  children?: unknown;
}

const keysOf = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : []);

/** Attribute names a node sets: its attrs, what its bindings drive, what its rules set */
function attrsSet(node: LooseNode): string[] {
  const rules = Array.isArray(node.rules) ? node.rules : [];
  return [...new Set([...keysOf(node.attrs), ...keysOf(node.bindings), ...rules.flatMap((r: { set?: unknown }) => keysOf(r?.set))])];
}

function* walk(nodes: unknown): Generator<LooseNode> {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    yield node as LooseNode;
    yield* walk((node as LooseNode).children);
  }
}

/** Attribute names each plain kind and group reads */
const ALLOWED = new Map<string, Set<string>>([...PLAIN_KINDS, 'group' as const].map((k) => [k, new Set(plainSpecs(k).map((s) => s.name))]));

const quoted = (ids: string[]) => ids.map((i) => '"' + i + '"').join(', ');
const listIds = (ids: string[]) => (ids.length > 4 ? `${quoted(ids.slice(0, 3))} and ${ids.length - 3} more` : quoted(ids));
const idOf = (node: LooseNode) => (typeof node.id === 'string' || typeof node.id === 'number' ? String(node.id) : '?');

/**
 * Attributes shapes use that their kind doesn't have, one line per kind and attribute (works on
 * bodies not checked yet, e.g. with <<1.id>> placeholders). Parts and symbols have their own.
 */
export function shapeAttrProblems(nodes: unknown): string[] {
  const found = new Map<string, string[]>();
  for (const node of walk(nodes)) {
    const ok = typeof node.kind === 'string' ? ALLOWED.get(node.kind) : undefined;
    if (!ok) continue;
    for (const attr of attrsSet(node)) {
      if (ok.has(attr)) continue;
      const key = `${node.kind as string}\u0000${attr}`;
      found.set(key, [...(found.get(key) ?? []), idOf(node)]);
    }
  }
  return [...found].map(([key, ids]) => {
    const [kind, attr] = key.split('\u0000');
    const hint = INSTEAD[attr] ? ` (${INSTEAD[attr]})` : '';
    const article = /^[aeiou]/.test(kind) ? 'an' : 'a';
    return `${article} ${kind} has no "${attr}"${hint}, used on ${listIds(ids)}. See "Shape attributes" in api_reference visuals.`;
  });
}
