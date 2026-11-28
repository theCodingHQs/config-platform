/** A dataset field picker for the grid designer's dataset editors (filters, sort, grouping) */
import React from "react";
import type { DatasetFieldOption } from "./dataset-field-options";

interface Props {
  value: string;
  fields: DatasetFieldOption[];
  onChange: (path: string) => void;
  testId: string;
  label: string;
}

export function DatasetFieldSelect({ value, fields, onChange, testId, label }: Props) {
  const known = fields.some((f) => f.path === value);
  return (
    <select className="input input-sm" aria-label={label} data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
      {/* A path typed in an older template, or a field since renamed, stays visible rather than silently changing */}
      {!known && <option value={value}>{value}</option>}
      {fields.map((f) => (
        <option key={f.path} value={f.path}>
          {f.label}
        </option>
      ))}
    </select>
  );
}
