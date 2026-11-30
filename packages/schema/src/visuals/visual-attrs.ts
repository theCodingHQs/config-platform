/**
 * The attributes each plain kind of node reads: one list for the editor's inspector, the drawing
 * code and the Studio assistant. Anything else in a node's attrs is ignored when it is drawn.
 * Ready-made parts add their own properties (the web app's shapes); placed symbols add their inputs.
 */
import type { VisualNodeKind } from './visual-node.js';

/** Colours a ready-made part can be given, by name; each is a --vis-<name> token (tokens.css) */
export const SWATCHES = ['steel', 'blue', 'green', 'yellow', 'orange', 'red', 'purple', 'grey', 'dark', 'white'] as const;
export type Swatch = (typeof SWATCHES)[number];

interface PropBase {
  name: string;
  label: string;
  hint?: string;
  /** Can be set from live data (default true) */
  bindable?: boolean;
  /** Inspector section it's shown in */
  group?: string;
  /** Only meaningful in isometric drawings */
  isoOnly?: boolean;
}

export type PropSpec =
  | (PropBase & { kind: 'number'; default: number; min?: number; max?: number; step?: number; unit?: string })
  | (PropBase & { kind: 'boolean'; default: boolean })
  | (PropBase & { kind: 'text'; default: string })
  | (PropBase & { kind: 'swatch'; default: Swatch })
  | (PropBase & { kind: 'select'; default: string; options: ReadonlyArray<{ value: string; label: string }> })
  /** Any colour: a theme colour var(--vis-…), #hex, rgb(), or a gradient url(#id); "" = not set */
  | (PropBase & { kind: 'color'; default: string })
  /** Longer text in a monospace box: path data, point lists */
  | (PropBase & { kind: 'code'; default: string });

export const GROUPS = { place: 'Position', motion: 'Move along a path', look: 'Fill and outline', shape: 'Shape', text: 'Text', part: 'Properties', inputs: 'Inputs' } as const;

const n = (name: string, label: string, def: number, extra: Partial<Extract<PropSpec, { kind: 'number' }>> = {}): PropSpec => ({ name, label, kind: 'number', default: def, ...extra });
const opts = (...values: string[]) => values.map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1).replace(/-/g, ' ') }));

export const PIVOTS = ['center', 'anchor', 'top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const;

/** Placement every node has */
export const PLACE_SPECS: PropSpec[] = [
  n('x', 'X', 0, { group: GROUPS.place, step: 1 }),
  n('y', 'Y', 0, { group: GROUPS.place, step: 1 }),
  n('rotate', 'Rotate', 0, { group: GROUPS.place, min: -3600, max: 3600, step: 1, unit: '°' }),
  n('scaleX', 'Scale across', 1, { group: GROUPS.place, min: -100, max: 100, step: 0.05 }),
  n('scaleY', 'Scale up/down', 1, { group: GROUPS.place, min: -100, max: 100, step: 0.05 }),
  {
    name: 'pivot',
    label: 'Turn and scale around',
    kind: 'select',
    default: 'center',
    options: [{ value: 'center', label: 'Its centre' }, { value: 'anchor', label: 'Its anchor point (x, y)' }, ...opts('top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right')],
    group: GROUPS.place,
    bindable: false,
  },
  n('opacity', 'Opacity', 1, { group: GROUPS.place, min: 0, max: 1, step: 0.05 }),
  { name: 'visible', label: 'Visible', kind: 'boolean', default: true, group: GROUPS.place, hint: 'e.g. live.door.open' },
  {
    name: 'plane',
    label: 'Lay it on',
    kind: 'select',
    default: 'screen',
    options: [{ value: 'screen', label: 'The screen (flat)' }, { value: 'floor', label: 'The floor' }, { value: 'left-wall', label: 'A left wall' }, { value: 'right-wall', label: 'A right wall' }],
    group: GROUPS.place,
    isoOnly: true,
    hint: 'Turns a flat shape to lie on the isometric floor or a wall',
  },
  { name: 'shadow', label: 'Soft shadow', kind: 'boolean', default: false, group: GROUPS.place },
  {
    name: 'followPath',
    label: 'Path to follow',
    kind: 'text',
    default: '',
    group: GROUPS.motion,
    bindable: false,
    hint: 'The name of a line, polyline, polygon or path in this drawing; X and Y then shift it from the path',
  },
  n('progress', 'How far along', 0, { group: GROUPS.motion, min: 0, max: 100, step: 0.5, unit: '%', hint: 'e.g. scale(live.cart.position, 0, 30700, 0, 100)' }),
  { name: 'followTurn', label: 'Turn with the path', kind: 'boolean', default: false, group: GROUPS.motion },
];

const color = (name: string, label: string, def = ''): PropSpec => ({ name, label, kind: 'color', default: def, group: GROUPS.look });

/** Fill and outline (shapes and groups; a group's are used by shapes inside it that don't set their own) */
export const LOOK_SPECS: PropSpec[] = [
  color('fill', 'Fill'),
  n('fillOpacity', 'Fill opacity', 1, { group: GROUPS.look, min: 0, max: 1, step: 0.05 }),
  color('stroke', 'Outline'),
  n('strokeWidth', 'Outline width', 1, { group: GROUPS.look, min: 0, max: 200, step: 0.5 }),
  n('strokeOpacity', 'Outline opacity', 1, { group: GROUPS.look, min: 0, max: 1, step: 0.05 }),
  { name: 'strokeDasharray', label: 'Dashes', kind: 'text', default: '', group: GROUPS.look, hint: 'Dash and gap lengths, e.g. 6 4 (empty = solid)' },
  { name: 'strokeLinecap', label: 'Line ends', kind: 'select', default: 'butt', options: opts('butt', 'round', 'square'), group: GROUPS.look },
  { name: 'strokeLinejoin', label: 'Corners', kind: 'select', default: 'miter', options: opts('miter', 'round', 'bevel'), group: GROUPS.look },
];

const shape = (specs: PropSpec[]) => specs.map((s) => ({ ...s, group: s.group ?? GROUPS.shape }));

/** Plain shapes: drawn from their attributes alone */
export type PlainShapeKind = Exclude<VisualNodeKind, 'preset' | 'symbol' | 'group'>;

/** Each plain shape's own geometry */
export const SHAPE_GEOMETRY: Record<PlainShapeKind, PropSpec[]> = {
  rect: shape([n('width', 'Width', 80, { min: 0, max: 10_000 }), n('height', 'Height', 50, { min: 0, max: 10_000 }), n('rx', 'Corner radius', 0, { min: 0, max: 5000 })]),
  ellipse: shape([n('rx', 'Radius across', 30, { min: 0, max: 10_000 }), n('ry', 'Radius up/down', 30, { min: 0, max: 10_000 })]),
  line: shape([n('x1', 'Start X', 0), n('y1', 'Start Y', 0), n('x2', 'End X', 80), n('y2', 'End Y', 0)]),
  polyline: shape([{ name: 'points', label: 'Points', kind: 'code', default: '0,0 40,20 80,0', hint: 'x,y pairs separated by spaces' }]),
  polygon: shape([{ name: 'points', label: 'Points', kind: 'code', default: '0,0 80,0 40,60', hint: 'x,y pairs separated by spaces' }]),
  path: shape([{ name: 'd', label: 'Path data', kind: 'code', default: 'M0 0 L80 0 L40 60 Z', hint: 'SVG path commands (M, L, C, A, Z…)' }]),
  text: [
    { name: 'text', label: 'Text', kind: 'text', default: 'Text', group: GROUPS.text, hint: 'e.g. concat(live.line1.count, " pcs")' },
    n('fontSize', 'Size', 14, { group: GROUPS.text, min: 1, max: 1000 }),
    { name: 'fontWeight', label: 'Weight', kind: 'select', default: '400', options: [{ value: '400', label: 'Regular' }, { value: '500', label: 'Medium' }, { value: '600', label: 'Semibold' }, { value: '700', label: 'Bold' }, { value: '800', label: 'Extra bold' }], group: GROUPS.text },
    { name: 'fontFamily', label: 'Font', kind: 'select', default: 'inherit', options: [{ value: 'inherit', label: "The app's font" }, { value: 'monospace', label: 'Monospace' }, { value: 'serif', label: 'Serif' }], group: GROUPS.text },
    { name: 'textAnchor', label: 'Align', kind: 'select', default: 'start', options: [{ value: 'start', label: 'Left of x' }, { value: 'middle', label: 'Centred on x' }, { value: 'end', label: 'Right of x' }], group: GROUPS.text },
    { name: 'baseline', label: 'Vertical', kind: 'select', default: 'auto', options: [{ value: 'auto', label: 'Sits on y' }, { value: 'middle', label: 'Centred on y' }, { value: 'hanging', label: 'Hangs from y' }], group: GROUPS.text },
  ],
  image: shape([
    { name: 'href', label: 'Picture link', kind: 'text', default: '', hint: 'An https:// link to a picture' },
    n('width', 'Width', 120, { min: 0, max: 10_000 }),
    n('height', 'Height', 80, { min: 0, max: 10_000 }),
    { name: 'fit', label: 'Fit', kind: 'select', default: 'contain', options: [{ value: 'contain', label: 'Fit inside' }, { value: 'cover', label: 'Fill and crop' }, { value: 'stretch', label: 'Stretch' }] },
  ]),
};

/** Everything a plain shape or a group reads */
export function plainSpecs(kind: PlainShapeKind | 'group'): PropSpec[] {
  if (kind === 'group') return [...PLACE_SPECS, ...LOOK_SPECS];
  if (kind === 'image') return [...PLACE_SPECS, ...SHAPE_GEOMETRY.image];
  return [...PLACE_SPECS, ...SHAPE_GEOMETRY[kind], ...LOOK_SPECS];
}
