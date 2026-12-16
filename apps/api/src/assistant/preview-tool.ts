/**
 * The assistant's eyes: preview_visual shows it a picture of a drawing — a draft it is about to
 * propose, or a saved visual — drawn by the person's browser exactly as the app draws it. It looks,
 * fixes what is off, and only then proposes.
 */
import { VisualDefinitionSchema, type VisualDefinition } from '@config-platform/schema';
import type { AssistantTool, ToolContext, ToolOutput } from './assistant-tools.js';
import { shapeAttrProblems } from './visual-shapes.js';

/** Looks per question: enough to check, fix and check again a couple of times */
export const MAX_LOOKS = 4;
const MAX_SYMBOLS = 10;

const looks = new WeakMap<ToolContext, number>();

const problemsOf = (label: string, issues: { path: PropertyKey[]; message: string }[]) =>
  issues.slice(0, 6).map((i) => `${label}: ${i.path.join('.') || 'definition'}: ${i.message}`);

interface Drawing {
  name: string;
  kind: 'drawing' | 'symbol';
  definition: VisualDefinition;
}

/** The drawing to look at: a saved visual by id, or a draft; a string says what is wrong */
async function drawingFrom(args: Record<string, any>, ctx: ToolContext): Promise<Drawing | string> {
  if (typeof args.visualId === 'string' && args.visualId) {
    const res = await ctx.get(`/visuals/${encodeURIComponent(args.visualId)}`);
    if (res.status !== 200) return `There is no visual "${args.visualId}" (read GET /visuals for the ids).`;
    return { name: res.body.name, kind: res.body.kind, definition: res.body.definition };
  }
  const draft = args.visual;
  if (!draft || typeof draft !== 'object') return 'Give visual (the draft: { name, kind, definition }) or visualId (a saved visual).';
  const parsed = VisualDefinitionSchema.safeParse(draft.definition);
  if (!parsed.success) return `The drawing isn't valid yet:\n${problemsOf('definition', parsed.error.issues).join('\n')}`;
  return { name: typeof draft.name === 'string' && draft.name ? draft.name : 'Draft', kind: draft.kind === 'symbol' ? 'symbol' : 'drawing', definition: parsed.data };
}

export const PREVIEW_TOOL: AssistantTool = {
  name: 'preview_visual',
  description:
    'See how a visual looks: the person\'s browser draws it exactly as the app will (theme colours, built-in and saved symbols, live values where tags have data) and you get a picture. ' +
    'Use it on every drawing or symbol you build or change, before propose_changes: compare the picture with what was asked (and any reference picture) — layout, sizes, overlaps, alignment, colours, readable text — fix what is off and look again. ' +
    `Give visual (the draft you will propose) plus symbols for any symbols it places that aren't saved yet (with the ref the draft uses, e.g. "<<1.id>>"); or visualId to see a saved visual. At most ${MAX_LOOKS} looks per question.`,
  parameters: {
    type: 'object',
    properties: {
      visual: {
        type: 'object',
        description: 'The draft: { name, kind: "drawing" | "symbol", definition } — the same as the body you will propose',
        properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['drawing', 'symbol'] }, definition: { type: 'object' } },
        required: ['definition'],
      },
      symbols: {
        type: 'array',
        description: 'Symbols the draft places that are not saved yet',
        items: { type: 'object', properties: { ref: { type: 'string' }, definition: { type: 'object' } }, required: ['ref', 'definition'] },
      },
      visualId: { type: 'string', description: 'A saved visual to look at instead of a draft' },
    },
    additionalProperties: false,
  },
  describe: () => 'Looking at the drawing',
  run: async (args, ctx): Promise<string | ToolOutput> => {
    if (!ctx.preview) return "Pictures of drawings aren't available here.";
    const used = looks.get(ctx) ?? 0;
    if (used >= MAX_LOOKS) return `You have looked ${MAX_LOOKS} times in this question; go by the last picture.`;

    const drawing = await drawingFrom(args, ctx);
    if (typeof drawing === 'string') return drawing;
    const symbols: Array<{ ref: string; definition: VisualDefinition }> = [];
    for (const s of (Array.isArray(args.symbols) ? args.symbols : []).slice(0, MAX_SYMBOLS)) {
      const parsed = VisualDefinitionSchema.safeParse(s?.definition);
      if (!parsed.success) return `Symbol "${String(s?.ref)}" isn't valid yet:\n${problemsOf('definition', parsed.error.issues).join('\n')}`;
      symbols.push({ ref: String(s.ref), definition: parsed.data });
    }

    looks.set(ctx, used + 1);
    const picture = await ctx.preview({ name: drawing.name, kind: drawing.kind, definition: drawing.definition }, symbols);
    const ignored = [drawing.definition, ...symbols.map((s) => s.definition)].flatMap((d) => shapeAttrProblems(d.nodes));
    const text = [
      `This is "${drawing.name}" as the app draws it (${drawing.definition.width}×${drawing.definition.height}${picture.note ? `, ${picture.note}` : ''}). Bound values show the current live data, or the set values where a tag has none.`,
      'Compare it with what was asked and any reference picture: layout and proportions, sizes, overlaps, alignment, colours, readable text, parts missing or in the wrong place. Fix what is off and look again, or propose it if it is right.',
      ...(ignored.length ? ['These will be ignored when drawn — fix them:', ...ignored] : []),
    ].join('\n');
    return { text, images: [{ mediaType: 'image/png', data: picture.image }] };
  },
};
