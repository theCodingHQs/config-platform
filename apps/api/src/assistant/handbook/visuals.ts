/**
 * The visuals chapter: how drawings really work, built from the code's own lists (built-in
 * symbols, ready-made parts, colours, effects, shape attributes) plus what we learned the hard way.
 */
import { PART_GUIDE, VIS_COLOR_TOKENS, VISUAL_EFFECTS, type VisualInputDef } from '@config-platform/schema';
import { BUILTIN_SYMBOLS } from '@config-platform/schema/visual-library';
import { shapeAttrsText } from '../visual-shapes.js';
import { MAX_LOOKS } from '../preview-tool.js';

/** What each effect looks like */
export const EFFECT_WORDS: Record<string, string> = {
  blink: 'on/off to 25% opacity every 0.9 s',
  pulse: 'fades to 35% and back over 1.6 s',
  spin: 'one turn per 2 s around the middle of the shape itself',
  flow: 'moves the dashes along a line (only with strokeDasharray on it or its group), one cycle per 0.8 s',
  shake: '±1.5 px every 0.35 s',
};

const inputText = (i: VisualInputDef) => `${i.name} (${i.type}${i.default !== undefined && i.default !== '' ? ` = ${JSON.stringify(i.default)}` : ''})`;

function builtinsText(): string {
  return BUILTIN_SYMBOLS.map((s) => {
    const def = s.build();
    return `- ${s.id} — ${s.name}, ${def.width}×${def.height}: ${s.description}. Inputs: ${(def.inputs ?? []).map(inputText).join(', ')}.`;
  }).join('\n');
}

const partsText = () =>
  Object.entries(PART_GUIDE)
    .map(([type, p]) => `- ${type}: ${p.about} Props: ${Object.entries(p.props).map(([k, v]) => `${k} (${v})`).join('; ')}.`)
    .join('\n');

const tokensText = () => Object.entries(VIS_COLOR_TOKENS).map(([k, v]) => `${k} (${v})`).join(', ');

export const visualsChapter = () => `## How visuals work
A visual is { name, kind: "drawing" | "symbol", definition }. definition: width and height (whole numbers, default 1200×700), mode "flat" or "isometric", grid (also shows the floor grid on pages when true; set false for finished panels), gridSize, background (a colour), frame (border and the theme floor colour behind; on unless false), paints (gradients), inputs (symbols only), nodes (the shapes, drawn in list order: later ones on top).
On a page, the "visual" block shows it: without a height it fills the block's width at the drawing's aspect ratio; with a height it is scaled to fit and centred. Anything outside 0..width × 0..height is cut off.

### Use what exists first
Built-in symbols — place them with ref "builtin:<name>"; they look professional, follow light and dark mode and are already animated:
${builtinsText()}
Status inputs take running, idle, stopped or alarm ("" = no data).
Place one: { "id": "g1", "kind": "symbol", "ref": "builtin:gauge", "attrs": { "x": 40, "y": 60, "label": "Speed", "min": 0, "max": 120, "unit": "m/min" }, "bindings": { "value": "live.line1.speed" } }.
Workspace symbols (GET /visuals, kind symbol) are placed the same way by id. Read a small existing visual or symbol to copy the house style.

Ready-made parts (kind "preset", ref = the type) — isometric 3D pieces, for isometric drawings (all but label and value draw isometric boxes even in flat mode). They have their own props (below) and no fill or stroke; size them with their props, not scaleX/Y; use "turned" instead of rotate.
${partsText()}

### Shapes
${shapeAttrsText()}
Unknown attribute names are ignored when drawn, so the pre-check refuses them. Also silently wrong: an unset fill draws black; a line or polyline without stroke is invisible; fontWeight takes "400"–"800" (not "bold"); fontFamily takes inherit, monospace or serif; text has no wrapping or line breaks (one text per line); hidden: true hides a shape on pages too.
Defaults are never written out: inside a group with strokeWidth 3, a child can't go back to exactly 1 (use 1.01); the same goes for opacity 1.

### Colours
Use theme colours: var(--vis-<name>) with ${tokensText()}.
Tints: color-mix(in srgb, var(--vis-steel) 40%, transparent) or mixed with var(--vis-white), var(--vis-shade) or var(--vis-light). Raw colours (#hex, rgb) work but don't follow dark mode — use them only to match a colour the person asked for. rgb(… / 50%) and url() other than url(#id) are refused; use the opacity attributes for transparency.
Gradients: definition.paints [{ id, type: "linear" | "radial", x1, y1, x2, y2 (or cx, cy, r) as fractions of each shape's box, stops: [{ offset 0–1, color, opacity? }] }], used as fill or stroke "url(#id)" exactly. A symbol sees only its own paints. background can't be a gradient; a gradient on a flat line doesn't show.

### Symbols you make
A symbol is a visual with kind "symbol", its own small canvas (width/height only set its editing area and thumbnail) and definition.inputs [{ name, label, type: number | text | boolean | color, default }]. Its shapes use inputs.<name> in bindings and rules. Input names can't be x, y, rotate, scaleX, scaleY, pivot, opacity, visible, plane or shadow.
A placed copy is drawn 1:1 from its x, y — width/height on a copy are ignored; resize with scaleX/scaleY and pivot "anchor". Only two levels of symbols load (drawing → symbol → symbol). When a part repeats three or more times and no built-in fits, make a symbol in the same proposal (POST /visuals, kind "symbol") and place copies with ref "<<1.id>>".

### Live behaviour
- bindings: attribute ← expression, e.g. "fill": "live.m1.status == \\"alarm\\" ? \\"var(--vis-alarm)\\" : \\"var(--vis-on)\\"".
- rules: [{ when, set: { attribute: value }, effect? }], applied in order (the later wins); bindings beat rules on the same attribute.
- effects: [{ type, when?, speed 0.05–20 }] (at most 5): ${Object.entries(EFFECT_WORDS).map(([k, v]) => `${k} — ${v}`).join('; ')}. Allowed: ${VISUAL_EFFECTS.join(', ')}.
- smooth: milliseconds over which numbers glide (colours and text jump).
- Movement along a line: followPath = the name of a line/polyline/polygon/path/rect/ellipse, progress 0–100, followTurn.
- Numbers are kept inside an attribute's range (opacity 0–1, progress 0–100). Text attributes show String(value): use concat(round(v, 1), " kg"). Truthy text: "", "0", "false", "off", "no" count as false.
- Needles and dials: a group at the hub (x, y = hub), the needle drawn from 0,0 upward, pivot "anchor", "rotate": "scale(live.x, 0, 100, -120, 120)", smooth 600. Levels: bind a rect's height and y together, smooth 900. No data: "opacity": "inputs.status ? 1 : 0.5".
- A status a part or built-in doesn't know (e.g. "fault") falls back to its default (machine: running = green); map it with pick(live.m.state, "fault", "alarm", "ok", "running", "idle").

### Isometric drawings
x, y stay screen pixels. A floor point (u, v) in tiles, height z: x = (u − v) × 32, y = (u + v) × 16 − z × 36, from the canvas's (0, 0) (pick an origin such as 448, 160 and add). There is no depth sorting: list nodes back to front (by u + v), zones first. plane (flat shapes, groups, symbol copies in isometric drawings): "floor", "left-wall" or "right-wall" lays them on the floor or a wall (on walls draw upward with negative y).

### Building a good-looking panel (house style)
- Cards and panels: rect fill var(--vis-label-bg), stroke color-mix(in srgb, var(--vis-steel) 40%, transparent), strokeWidth 1–1.5, rx 6–12.
- Text: var(--vis-label); secondary var(--vis-grey). Values monospace, fontWeight "700"–"800", size 15–18; labels size 9–12, weight "600"–"700"; textAnchor "middle" for centred values.
- Status lamps: a 12–18 px rect or ellipse, unlit color-mix(in srgb, var(--vis-steel) 45%, transparent); rules set var(--vis-on) / var(--vis-idle) / var(--vis-alarm); alarm also blinks.
- Shadows: shadow: true, or an ellipse in var(--vis-shade) at opacity 0.12 under the part.
- Keep it compact: one reply can only write so much (about 300 shapes is plenty). Reuse symbols, draw runs of tick marks or grid lines as one path ("M x y L x y M …"), leave out tiny decoration and unreadable text, and plan the layout briefly instead of writing it out in your thinking.
- Rebuilding from a picture: match the layout (sections, their proportions and order), the kinds of parts and the colour roles; use built-in symbols for gauges, lamps, tanks and values; wire every value to a live tag that exists (GET /live/tags) — say which tags you used and which parts have no data yet.

### Look before you propose (preview_visual)
You can see a drawing: preview_visual has the person's browser draw your draft exactly as the app will (theme colours, built-in and saved symbols, live values) and gives you the picture.
- Every new or changed drawing or symbol: preview it before propose_changes. Pass the draft as visual, and every symbol it places that isn't saved yet in symbols with the ref the draft uses ("<<1.id>>"). To see a symbol on its own, preview the symbol itself.
- Check: does it match the request or reference picture (sections, proportions, order)? Anything overlapping, cut off at the edges, misaligned or too small to read? Circles and needles where they belong? Colours right in this mode? Then fix and look again — at most ${MAX_LOOKS} looks per question, so fix everything you saw at once.
- To see what an existing visual looks like now (e.g. before restyling it), preview it by visualId.
- In your answer, say briefly what you checked; the person sees the pictures you looked at.

### Changing an existing visual
Read it (GET /visuals/:id), change only what was asked, and send the whole visual back with expectedVersion = the version you read. Keep every binding, rule, effect and live tag as it was unless asked — "make it modern" means the look, never the behaviour. A save is refused for: duplicate ids anywhere in the tree, duplicate paint ids, more than 5000 shapes, nesting deeper than 12, a symbol placing itself, a missing or old expectedVersion. Visuals keep no history: there is no undo.
Drawing problems (an unknown tag, a failing expression) show next to the setting in the Visuals editor; pages show nothing.`;
