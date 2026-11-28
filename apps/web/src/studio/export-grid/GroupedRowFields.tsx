/**
 * The Fields panel's columns for a grouped dataset: each grouping and each total, to add to a
 * repeating region so it lists one row per group. Grouped rows are keyed by the grouping's field
 * path and the total's id, which is what these region columns read.
 */
import React from "react";
import type { GridDatasetDefinition } from "@config-platform/schema";
import type { DatasetFieldOption } from "./dataset-field-options";
import { groupLabel } from "./DatasetGroupingEditor";

interface Props {
  dataset: GridDatasetDefinition;
  fields: DatasetFieldOption[];
  canAddToRegion: boolean;
  onAddToRegion: (fieldId: string, label: string) => void;
}

const item: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "var(--space-2)",
  padding: "var(--space-2)",
  backgroundColor: "var(--surface)",
  border: "var(--border-width) solid var(--border)",
  borderRadius: "var(--radius-control)",
  fontSize: "var(--font-size-xs)",
};

export function GroupedRowFields({ dataset, fields, canAddToRegion, onAddToRegion }: Props) {
  const groups = dataset.groupBy || [];
  if (!groups.length) return null;
  const columns = [
    ...groups.map((g) => ({ id: g.fieldPath, label: groupLabel(g, fields), kind: "Group" })),
    ...(dataset.aggregates || []).map((a) => ({ id: a.id, label: a.name, kind: `${a.fn.toUpperCase()}(${a.fieldPath || "*"}) per group` })),
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }} data-testid="grouped-row-fields">
      <span style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>Grouped rows</span>
      {!canAddToRegion && (
        <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>
          Add a repeating region for this dataset to list one row per group.
        </span>
      )}
      {columns.map((col) => (
        <div key={col.id} style={item}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 500 }}>{col.label}</div>
            <div style={{ color: "var(--text-muted)" }}>{col.kind}</div>
          </div>
          {canAddToRegion && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid={`group-region-${col.id}`}
              onClick={() => onAddToRegion(col.id, col.label)}
              style={{ fontSize: "var(--font-size-xs)", padding: "var(--space-1) var(--space-2)", flexShrink: 0 }}
            >
              + Region
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
