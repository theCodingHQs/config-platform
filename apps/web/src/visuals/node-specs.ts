/**
 * The attributes each kind of node has: what the inspector shows, what bindings and rules can set,
 * and the defaults. Ready-made parts add their own properties; symbols add their inputs.
 */
import { GROUPS, PLACE_SPECS, SHAPE_GEOMETRY as GEOMETRY, plainSpecs, type VisualInputDef, type VisualNode, type VisualNodeKind } from "@config-platform/schema";
import { shapeOf, type PropSpec } from "./shapes";

// The lists themselves live in the schema package, so the Studio assistant goes by the same ones
export { GROUPS, PIVOTS, PLACE_SPECS, LOOK_SPECS } from "@config-platform/schema";

const INPUT_KIND: Record<VisualInputDef["type"], PropSpec["kind"]> = { number: "number", text: "text", boolean: "boolean", color: "color" };

/** A symbol's inputs as properties of a placed copy */
export function inputSpecs(inputs: readonly VisualInputDef[] = []): PropSpec[] {
  return inputs.map((i) => {
    const kind = INPUT_KIND[i.type];
    const fallback = kind === "number" ? 0 : kind === "boolean" ? false : "";
    return { name: i.name, label: i.label || i.name, kind, default: (i.default ?? fallback) as never, group: GROUPS.inputs } as PropSpec;
  });
}

/** Everything a node can be given */
export function specsFor(node: Pick<VisualNode, "kind" | "ref">, symbolInputs?: readonly VisualInputDef[]): PropSpec[] {
  switch (node.kind) {
    case "preset": {
      const part = node.ref ? shapeOf(node.ref) : undefined;
      const place = PLACE_SPECS.map((s) => (s.name === "pivot" ? ({ ...s, default: "anchor" } as PropSpec) : s)).filter((s) => s.name !== "plane");
      const turn: PropSpec[] = part && !part.noTurn ? [{ name: "turned", label: "Turned a quarter", kind: "boolean", default: false, group: GROUPS.part }] : [];
      return [...place, ...(part?.props.map((p) => ({ ...p, group: GROUPS.part })) ?? []), ...turn];
    }
    case "symbol":
      return [...PLACE_SPECS, ...inputSpecs(symbolInputs)];
    default:
      return plainSpecs(node.kind);
  }
}

/** Attributes a new node of this kind starts with (beyond placement) */
export function startingAttrs(kind: VisualNodeKind): Record<string, string | number | boolean> {
  const geometry = kind in GEOMETRY ? GEOMETRY[kind as keyof typeof GEOMETRY] : [];
  const attrs: Record<string, string | number | boolean> = Object.fromEntries(geometry.map((s) => [s.name, s.default]));
  if (kind === "text") return { ...attrs, fill: "var(--vis-label)" };
  if (kind === "line" || kind === "polyline" || kind === "path") return { ...attrs, fill: kind === "path" ? "var(--vis-white)" : "none", stroke: "var(--vis-dark)", strokeWidth: 2 };
  if (kind === "image") return attrs;
  return { ...attrs, fill: "var(--vis-white)", stroke: "var(--vis-steel)", strokeWidth: 1.5 };
}
