/**
 * The names a dataset's rows can be read by: its fields (by id, name or path), and for a grouped
 * dataset its groupings (by field path) and totals (by id) — what the export fills cells and
 * region columns from. Checking bindings against fields alone refused grouped datasets.
 */
import type { GridDatasetDefinition } from "@config-platform/schema";

export function datasetRowKeys(ds: GridDatasetDefinition): Set<string> {
  const keys = new Set<string>();
  for (const f of ds.fields || []) {
    for (const k of [f.id, f.name, f.fieldPath]) if (k) keys.add(k);
  }
  for (const g of ds.groupBy || []) keys.add(g.fieldPath);
  for (const a of ds.aggregates || []) keys.add(a.id);
  return keys;
}
