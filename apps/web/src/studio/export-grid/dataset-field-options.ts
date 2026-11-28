/**
 * The fields a dataset's filters, sort and grouping can use, with the path the server's dataset
 * query resolves: "status" on the base entity, "machine.name" through the join named "machine".
 */
import type { GridDatasetDefinition, GridDatasetJoin } from "@config-platform/schema";

export interface DatasetFieldOption {
  path: string;
  label: string;
  /** The entity field type ("text", "number", "date"…), so editors can offer fitting inputs */
  type: string;
}

interface EntityLike {
  id: string;
  name?: string;
  label?: string;
  fields?: Array<{ id: string; name: string; label?: string; type: string; config?: Record<string, any> }>;
  columns?: EntityLike["fields"];
}

/** Every record has these; they're dates, so they suit "this month's records" and time grouping */
const SYSTEM_FIELDS: Array<Omit<DatasetFieldOption, "path"> & { name: string }> = [
  { name: "created_at", label: "Created", type: "date" },
  { name: "updated_at", label: "Last updated", type: "date" },
];

const entityFields = (entity: EntityLike | undefined) => entity?.fields ?? entity?.columns ?? [];

/** "machine" for a join on the base entity, "machine.line" for one chained after it */
function joinPath(join: GridDatasetJoin, joins: GridDatasetJoin[], seen = new Set<string>()): string {
  const own = join.name || join.referenceFieldId;
  const parent = join.parentJoinId ? joins.find((j) => j.id === join.parentJoinId) : undefined;
  if (!parent || seen.has(parent.id)) return own;
  seen.add(join.id);
  return `${joinPath(parent, joins, seen)}.${own}`;
}

function fieldsOf(entity: EntityLike | undefined, prefix: string, labelPrefix: string): DatasetFieldOption[] {
  const fields = entityFields(entity).map((f) => ({ name: f.name, label: f.label || f.name, type: f.type }));
  return [...fields, ...SYSTEM_FIELDS].map((f) => ({
    path: prefix ? `${prefix}.${f.name}` : f.name,
    label: labelPrefix ? `${labelPrefix} › ${f.label}` : f.label,
    type: f.type,
  }));
}

export function datasetFieldOptions(dataset: GridDatasetDefinition, entities: EntityLike[]): DatasetFieldOption[] {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const base = byId.get(dataset.source.baseEntityId);
  const joins = dataset.source.joins || [];
  return [
    ...fieldsOf(base, "", ""),
    ...joins.flatMap((join) => {
      const target = join.targetEntityId ? byId.get(join.targetEntityId) : undefined;
      const path = joinPath(join, joins);
      return fieldsOf(target, path, join.name || target?.label || path);
    }),
  ];
}
