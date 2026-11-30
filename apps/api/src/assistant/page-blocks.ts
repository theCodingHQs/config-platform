/**
 * Page blocks for the assistant: each block's props schema (the same ones the app checks when it
 * shows a page), and the pre-check of a page draft. The server stores block props unchecked, so a
 * wrong prop would only show up later as a red "Invalid props" box on the page.
 */
import type { ZodTypeAny } from 'zod';
import {
  ButtonPropsSchema,
  CardPropsSchema,
  ChartPropsSchema,
  DetailsPropsSchema,
  ExportButtonPropsSchema,
  FormPropsSchema,
  GridPropsSchema,
  InputPropsSchema,
  ModalPropsSchema,
  SelectPropsSchema,
  StackPropsSchema,
  StatPropsSchema,
  TablePropsSchema,
  TabsPropsSchema,
  TextPropsSchema,
  VisualPropsSchema,
  type NodeType,
} from '@config-platform/schema';

export const BLOCK_PROPS: Record<NodeType, ZodTypeAny> = {
  stack: StackPropsSchema,
  text: TextPropsSchema,
  button: ButtonPropsSchema,
  exportButton: ExportButtonPropsSchema,
  table: TablePropsSchema,
  form: FormPropsSchema,
  modal: ModalPropsSchema,
  select: SelectPropsSchema,
  input: InputPropsSchema,
  details: DetailsPropsSchema,
  grid: GridPropsSchema,
  card: CardPropsSchema,
  tabs: TabsPropsSchema,
  stat: StatPropsSchema,
  chart: ChartPropsSchema,
  visual: VisualPropsSchema,
};

/** Blocks that show their children */
const CONTAINERS = new Set(['stack', 'grid', 'card', 'modal', 'tabs']);
const MAX_PROBLEMS = 12;

interface LooseBlock {
  id?: unknown;
  type?: unknown;
  props?: unknown;
  children?: unknown;
}

const hasExpression = (v: unknown) => typeof v === 'string' && v.includes('{{');
const at = (obj: unknown, path: PropertyKey[]) => path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<PropertyKey, unknown>)[k] : undefined), obj);

/** Problems in one block's props; values worked out from {{ }} are left to the page (their type isn't known yet) */
function propProblems(type: NodeType, id: string, props: unknown): string[] {
  const parsed = BLOCK_PROPS[type].safeParse(props ?? {});
  if (parsed.success) return [];
  return parsed.error.issues
    .filter((issue) => !issue.path.some((_, i) => hasExpression(at(props, issue.path.slice(0, i + 1)))))
    .map((issue) => `block "${id}" (${type}): props.${issue.path.join('.') || '(all)'}: ${issue.message}`);
}

function* walk(block: unknown): Generator<LooseBlock> {
  if (!block || typeof block !== 'object') return;
  yield block as LooseBlock;
  const children = (block as LooseBlock).children;
  if (Array.isArray(children)) for (const child of children) yield* walk(child);
}

/** What would break when the page is shown; [] for a starter or a body without a draft */
export function pageDraftProblems(body: unknown): string[] {
  const draft = (body as { draft?: unknown } | null)?.draft;
  if (!draft || typeof draft !== 'object' || '$starter' in draft) return [];
  const problems: string[] = [];
  if ((draft as { route?: unknown }).route === '/') problems.push('route "/" is the app\'s start page; give the page its own route');
  const seen = new Set<string>();
  for (const block of walk((draft as { root?: unknown }).root)) {
    const id = typeof block.id === 'string' ? block.id : '?';
    if (seen.has(id)) problems.push(`two blocks share the id "${id}"`);
    seen.add(id);
    const type = block.type as NodeType;
    if (!(typeof type === 'string' && type in BLOCK_PROPS)) {
      problems.push(`block "${id}": there is no block type "${String(block.type)}"`);
      continue;
    }
    problems.push(...propProblems(type, id, block.props));
    if (!CONTAINERS.has(type) && Array.isArray(block.children) && block.children.length) {
      problems.push(`block "${id}" (${type}) can't hold children; put them in a stack, grid, card, modal or tabs`);
    }
  }
  return problems.length > MAX_PROBLEMS ? [...problems.slice(0, MAX_PROBLEMS), `…and ${problems.length - MAX_PROBLEMS} more`] : problems;
}
