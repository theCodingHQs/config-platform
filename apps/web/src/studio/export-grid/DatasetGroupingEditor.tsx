/**
 * A dataset's grouping in the grid designer: one row per group (per machine, per day…), with the
 * dataset's totals worked out for each. Date fields can be grouped by hour, day, week, month or year.
 */
import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { GridDatasetDefinition, GridDatasetGroupBy, GridDatasetTimeBucket } from "@config-platform/schema";
import type { DatasetFieldOption } from "./dataset-field-options";
import { DatasetFieldSelect } from "./DatasetFieldSelect";

interface Props {
  dataset: GridDatasetDefinition;
  fields: DatasetFieldOption[];
  onChange: (updater: (ds: GridDatasetDefinition) => GridDatasetDefinition) => void;
}

/** .input is full width; beside the field picker, a dropdown takes only what it needs */
const SIDE_CONTROL: React.CSSProperties = { width: "auto", flex: "0 0 auto" };

const BUCKETS: Array<[GridDatasetTimeBucket, string]> = [
  ["hour", "By hour"],
  ["day", "By day"],
  ["week", "By week"],
  ["month", "By month"],
  ["year", "By year"],
];

/** "Created by month", "Machine › Name": how a grouping reads in the designer */
export function groupLabel(group: GridDatasetGroupBy, fields: DatasetFieldOption[]): string {
  const label = fields.find((f) => f.path === group.fieldPath)?.label ?? group.fieldPath;
  const bucket = BUCKETS.find(([b]) => b === group.dateBucket)?.[1].toLowerCase();
  return bucket ? `${label} ${bucket}` : label;
}

export function DatasetGroupingEditor({ dataset, fields, onChange }: Props) {
  const groups = dataset.groupBy || [];
  const typeOf = (path: string) => fields.find((f) => f.path === path)?.type;
  const setGroups = (next: GridDatasetGroupBy[]) => onChange((ds) => ({ ...ds, groupBy: next }));
  const update = (index: number, next: GridDatasetGroupBy) => setGroups(groups.map((g, i) => (i === index ? next : g)));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }} data-testid="dataset-grouping">
      <span style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>Group rows by</span>
      <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>
        {groups.length
          ? "One row per group; the totals below are worked out for each."
          : "Not grouped: one row per record."}
      </span>
      {groups.map((group, index) => {
        const isDate = typeOf(group.fieldPath) === "date";
        return (
          <div key={index} style={{ display: "flex", gap: "var(--space-1)", alignItems: "center" }}>
            <DatasetFieldSelect
              testId={`group-field-${index}`}
              label="Group by"
              value={group.fieldPath}
              fields={fields}
              onChange={(path) =>
                // A bucket only applies to a date; a new date field starts by day
                update(index, { fieldPath: path, dateBucket: typeOf(path) === "date" ? (group.dateBucket ?? "day") : undefined })
              }
            />
            {isDate && (
              <select
                className="input input-sm"
                aria-label="Time bucket"
                data-testid={`group-bucket-${index}`}
                value={group.dateBucket ?? ""}
                style={SIDE_CONTROL}
                onChange={(e) => update(index, { ...group, dateBucket: (e.target.value || undefined) as GridDatasetTimeBucket | undefined })}
              >
                <option value="">Exact time</option>
                {BUCKETS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Remove grouping"
              onClick={() => setGroups(groups.filter((_, i) => i !== index))}
              style={{ color: "var(--danger)", padding: 2 }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        data-testid="add-group-btn"
        disabled={fields.length === 0}
        onClick={() => {
          const first = fields[0];
          setGroups([...groups, { fieldPath: first.path, ...(first.type === "date" ? { dateBucket: "day" as const } : {}) }]);
        }}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "var(--space-1)" }}
      >
        <Plus size={13} />
        <span>{groups.length ? "Then Group By" : "Add Grouping"}</span>
      </button>
    </div>
  );
}
