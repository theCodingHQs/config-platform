/**
 * Whether a node worked out the same as last time. Live data arrives for the whole drawing at
 * once, so most nodes re-work their attributes to identical values: keeping the previous result
 * then keeps its glide running and its shape from redrawing.
 */
import type { ResolvedNode } from "./resolve-props";

const sameRecord = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

const sameList = <T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean = (x, y) => x === y) =>
  a.length === b.length && a.every((x, i) => same(x, b[i]));

export function sameResolved(a: ResolvedNode, b: ResolvedNode): boolean {
  return (
    sameRecord(a.attrs, b.attrs) &&
    sameRecord(a.problems, b.problems) &&
    sameList(a.rulesOn, b.rulesOn) &&
    sameList(a.effects, b.effects, (x, y) => x.type === y.type && x.speed === y.speed)
  );
}
