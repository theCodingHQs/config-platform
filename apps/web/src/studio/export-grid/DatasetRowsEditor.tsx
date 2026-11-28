/**
 * A dataset's row settings in the grid designer: which records it keeps (filters), their order
 * (sort) and how many (row limit). Filters can compare with a fixed value or a template parameter.
 */
import React from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  GRID_LIMITS,
  type GridDatasetDefinition,
  type GridDatasetFilter,
  type GridDatasetFilterOp,
  type GridDatasetSort,
  type GridParameterDefinition,
} from "@config-platform/schema";
import type { DatasetFieldOption } from "./dataset-field-options";
import { DatasetFieldSelect as FieldSelect } from "./DatasetFieldSelect";

interface Props {
  dataset: GridDatasetDefinition;
  fields: DatasetFieldOption[];
  parameters: GridParameterDefinition[];
  onChange: (updater: (ds: GridDatasetDefinition) => GridDatasetDefinition) => void;
}

const OPERATORS: Record<string, GridDatasetFilterOp[]> = {
  number: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "in", "is_null", "not_null"],
  date: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_null", "not_null"],
  boolean: ["eq", "is_null", "not_null"],
  text: ["eq", "neq", "contains", "in", "is_null", "not_null"],
};

const OPERATOR_LABELS: Record<GridDatasetFilterOp, string> = {
  eq: "is",
  neq: "is not",
  gt: "greater than",
  gte: "at least",
  lt: "less than",
  lte: "at most",
  contains: "contains",
  in: "is one of",
  is_null: "is empty",
  not_null: "is not empty",
  between: "is between",
};

const DATE_LABELS: Partial<Record<GridDatasetFilterOp, string>> = { gt: "after", gte: "on or after", lt: "before", lte: "on or before" };

const operatorsFor = (type: string | undefined) => OPERATORS[type ?? "text"] ?? OPERATORS.text;
const operatorLabel = (op: GridDatasetFilterOp, type: string | undefined) => (type === "date" && DATE_LABELS[op]) || OPERATOR_LABELS[op];
const needsValue = (op: GridDatasetFilterOp) => op !== "is_null" && op !== "not_null";
/** A range keeps two values, a list several, the rest one */
const valueShape = (op: GridDatasetFilterOp) => (op === "between" ? "range" : op === "in" ? "list" : "single");

const sectionTitle: React.CSSProperties = { fontSize: "var(--font-size-xs)", fontWeight: 600 };
const itemBox: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-1)",
  padding: "var(--space-2)",
  backgroundColor: "var(--surface-subtle)",
  borderRadius: "var(--radius-control)",
};
/** .input is full width; beside the field picker, a dropdown takes only what it needs */
const SIDE_CONTROL: React.CSSProperties = { width: "auto", flex: "0 0 auto" };
const row: React.CSSProperties = { display: "flex", gap: "var(--space-1)", alignItems: "center" };
const removeButton: React.CSSProperties = { color: "var(--danger)", padding: 2 };

/** The value as the field's type, so "5" filters a number field as 5 */
function typed(raw: string, type: string | undefined): unknown {
  if (type === "number") return raw === "" ? undefined : Number(raw);
  if (type === "boolean") return raw === "true";
  return raw;
}

function ValueInput({ value, type, onChange, testId }: { value: unknown; type: string | undefined; onChange: (v: unknown) => void; testId: string }) {
  if (type === "boolean") {
    return (
      <select className="input input-sm" data-testid={testId} value={String(value ?? true)} onChange={(e) => onChange(typed(e.target.value, type))} style={{ flex: 1 }}>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  return (
    <input
      className="input input-sm"
      data-testid={testId}
      type={type === "number" ? "number" : type === "date" ? "date" : "text"}
      value={value === undefined || value === null ? "" : String(value)}
      onChange={(e) => onChange(typed(e.target.value, type))}
      placeholder="Value"
      style={{ flex: 1, minWidth: 0 }}
    />
  );
}

function FilterValue({ filter, type, parameters, onChange, index }: {
  filter: GridDatasetFilter;
  type: string | undefined;
  parameters: GridParameterDefinition[];
  onChange: (next: GridDatasetFilter) => void;
  index: number;
}) {
  if (!needsValue(filter.operator)) return null;
  // A range compares with a date-range parameter, other operators with a single-value one
  const fitting = parameters.filter((p) => (filter.operator === "between" ? p.type === "date_range" : p.type !== "date_range"));
  const source = filter.parameterId ?? "";
  const pair = Array.isArray(filter.value) ? filter.value : [undefined, undefined];
  return (
    <div style={row}>
      <select
        className="input input-sm"
        aria-label="Compare with"
        data-testid={`filter-source-${index}`}
        value={source}
        onChange={(e) => {
          const parameterId = e.target.value || undefined;
          onChange({ ...filter, parameterId, value: parameterId ? undefined : filter.value });
        }}
        style={{ ...SIDE_CONTROL, maxWidth: "45%" }}
      >
        <option value="">Fixed value</option>
        {fitting.map((p) => (
          <option key={p.id} value={p.id}>
            Parameter: {p.label || p.name}
          </option>
        ))}
      </select>
      {!source && filter.operator === "between" && (
        <>
          <ValueInput testId={`filter-value-${index}`} value={pair[0]} type={type} onChange={(v) => onChange({ ...filter, value: [v, pair[1]] })} />
          <span style={{ fontSize: "var(--font-size-xs)" }}>and</span>
          <ValueInput testId={`filter-value-to-${index}`} value={pair[1]} type={type} onChange={(v) => onChange({ ...filter, value: [pair[0], v] })} />
        </>
      )}
      {!source && filter.operator === "in" && (
        <input
          className="input input-sm"
          data-testid={`filter-value-${index}`}
          value={Array.isArray(filter.value) ? filter.value.join(", ") : ""}
          onChange={(e) => {
            const items = e.target.value.split(",").map((s) => s.trim());
            onChange({ ...filter, value: items.map((s) => (s === "" ? s : typed(s, type))) });
          }}
          onBlur={() => Array.isArray(filter.value) && onChange({ ...filter, value: filter.value.filter((v) => v !== "") })}
          placeholder="Values, separated by commas"
          style={{ flex: 1, minWidth: 0 }}
        />
      )}
      {!source && filter.operator !== "between" && filter.operator !== "in" && (
        <ValueInput testId={`filter-value-${index}`} value={filter.value} type={type} onChange={(v) => onChange({ ...filter, value: v })} />
      )}
    </div>
  );
}

export function DatasetRowsEditor({ dataset, fields, parameters, onChange }: Props) {
  const filters = dataset.filters || [];
  const sort = dataset.sort || [];
  const typeOf = (path: string) => fields.find((f) => f.path === path)?.type;
  // Sorting can also use a total (by its id) and the grouped columns
  const sortFields: DatasetFieldOption[] = [
    ...fields,
    ...(dataset.aggregates || []).map((a) => ({ path: a.id, label: `Total: ${a.name}`, type: "number" })),
  ];

  const setFilters = (next: GridDatasetFilter[]) => onChange((ds) => ({ ...ds, filters: next }));
  const setSort = (next: GridDatasetSort[]) => onChange((ds) => ({ ...ds, sort: next }));
  const updateFilter = (index: number, next: GridDatasetFilter) => setFilters(filters.map((f, i) => (i === index ? next : f)));

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }} data-testid="dataset-filters">
        <span style={sectionTitle}>Filters ({filters.length})</span>
        {filters.length === 0 && <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>Every record is included.</span>}
        {filters.map((filter, index) => {
          const type = typeOf(filter.fieldPath);
          const ops = operatorsFor(type);
          return (
            <div key={index} style={itemBox}>
              <div style={row}>
                <FieldSelect
                  testId={`filter-field-${index}`}
                  label="Filter field"
                  value={filter.fieldPath}
                  fields={fields}
                  onChange={(path) => {
                    const nextOps = operatorsFor(typeOf(path));
                    // A new field type starts from a clean value, and from "is" if the operator doesn't fit it
                    updateFilter(index, { fieldPath: path, operator: nextOps.includes(filter.operator) ? filter.operator : "eq", parameterId: filter.parameterId });
                  }}
                />
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove filter" onClick={() => setFilters(filters.filter((_, i) => i !== index))} style={removeButton}>
                  <Trash2 size={12} />
                </button>
              </div>
              <select
                className="input input-sm"
                aria-label="Condition"
                data-testid={`filter-operator-${index}`}
                value={filter.operator}
                onChange={(e) => {
                  const operator = e.target.value as GridDatasetFilterOp;
                  // Switching between one value, a list and a range starts that value fresh
                  const shapeChanged = valueShape(operator) !== valueShape(filter.operator);
                  updateFilter(index, { ...filter, operator, value: shapeChanged || !needsValue(operator) ? undefined : filter.value, parameterId: needsValue(operator) ? filter.parameterId : undefined });
                }}
              >
                {ops.map((op) => (
                  <option key={op} value={op}>
                    {operatorLabel(op, type)}
                  </option>
                ))}
              </select>
              <FilterValue filter={filter} type={type} parameters={parameters} index={index} onChange={(next) => updateFilter(index, next)} />
            </div>
          );
        })}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          data-testid="add-filter-btn"
          disabled={fields.length === 0}
          onClick={() => setFilters([...filters, { fieldPath: fields[0].path, operator: "eq" }])}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "var(--space-1)" }}
        >
          <Plus size={13} />
          <span>Add Filter</span>
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }} data-testid="dataset-sort">
        <span style={sectionTitle}>Sort</span>
        {sort.map((s, index) => (
          <div key={index} style={row}>
            <FieldSelect testId={`sort-field-${index}`} label="Sort by" value={s.fieldPath} fields={sortFields} onChange={(path) => setSort(sort.map((x, i) => (i === index ? { ...x, fieldPath: path } : x)))} />
            <select
              className="input input-sm"
              aria-label="Direction"
              data-testid={`sort-direction-${index}`}
              value={s.direction}
              style={SIDE_CONTROL}
              onChange={(e) => setSort(sort.map((x, i) => (i === index ? { ...x, direction: e.target.value as "asc" | "desc" } : x)))}
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove sort" onClick={() => setSort(sort.filter((_, i) => i !== index))} style={removeButton}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          data-testid="add-sort-btn"
          disabled={sortFields.length === 0}
          onClick={() => setSort([...sort, { fieldPath: sortFields[0].path, direction: "asc" }])}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "var(--space-1)" }}
        >
          <Plus size={13} />
          <span>{sort.length ? "Then Sort By" : "Add Sort"}</span>
        </button>
      </div>

      <label style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
        <span style={sectionTitle}>Row limit</span>
        <input
          type="number"
          className="input input-sm"
          data-testid="dataset-limit"
          min={1}
          max={GRID_LIMITS.MAX_RENDERED_DATA_ROWS}
          value={dataset.limit ?? ""}
          placeholder={`All rows (up to ${GRID_LIMITS.MAX_RENDERED_DATA_ROWS.toLocaleString()})`}
          onChange={(e) => {
            const n = Math.floor(Number(e.target.value));
            const limit = e.target.value === "" || !(n > 0) ? undefined : Math.min(n, GRID_LIMITS.MAX_RENDERED_DATA_ROWS);
            onChange((ds) => ({ ...ds, limit }));
          }}
        />
      </label>
    </>
  );
}
