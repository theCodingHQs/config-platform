/**
 * The data chapters: entities, fields, calculated fields, duplicate rules and records — how the
 * server really treats them (apps/api/src/schema, migrations, records) and the traps.
 */
import { CALCULATED_FIELD_TYPES, FieldTypeSchema, FILTER_OPS_BY_FIELD_TYPE } from '@config-platform/schema';

const filterOps = () =>
  Object.entries(FILTER_OPS_BY_FIELD_TYPE)
    .filter(([type]) => (FieldTypeSchema.options as readonly string[]).includes(type))
    .map(([type, ops]) => `${type}: ${ops.join(' ')}`)
    .join('; ');

export const entitiesChapter = () => `## How entities and fields work
### Entities
- name: letters, digits and underscores (use lowercase_with_underscores), unique in the workspace; label: what people see. Every entity has id, created_at and updated_at by itself; there is no owner/created-by field.
- Give all fields in POST /schema/entities at once. Field ids (c_…) are made by the server, so things that need a field id (the entity's displayFieldId, unique rules, page columns) come after: use <<field:entity.field>> in a later change.
- Set the entity's displayFieldId (PUT /schema/entities/:id) to its name/title field: links to it, imports and duplicate messages show that field. (A link field's own config.displayFieldId only affects exports.)
- version: every entity change (rename, add/change/delete field, unique rules) raises it by one and needs expectedVersion = the current one. The top-level "version" in a create reply is a workspace counter, not the entity's version: use <<version:entity>> (read fresh before each change) or entity.version.
- Deleting an entity drops its records, but link fields and formulas in other entities that point at it are not cleaned up and then fail. Remove those first.
- Plan limits may apply (e.g. 10 entities, 25 fields, 1000 records per entity): "Limit exceeded" means the plan's limit.

### Fields
Types: ${FieldTypeSchema.options.join(', ')}.
- text: config.maxLength makes a fixed-length column (can't grow later); usually leave it out.
- number: config.precision / config.scale are storage settings — precision without scale rounds to whole numbers, so leave both out unless asked; min / max are checked.
- boolean: unset is empty, not false (give defaultValue false when that matters).
- date: config.includeTime for date and time (can't be switched later); config.granularity "month" stores the 1st of the month. defaultNow does nothing.
- select: config.options [{ label, value, color? }]; records store the value (exact case).
- reference (a link): config.targetEntityId = the target entity's id (use <<entity:name>>). Records store the linked record's id.
- required, unique and defaultValue take effect only when the field is created — set them right the first time (turning required on later is only checked for new writes; turning unique on later isn't enforced). A required field can't be added to an entity that has records unless it has a defaultValue. Never make a calculated field required.
- PUT a field replaces its config entirely: send the whole config (options, formula…) or they are lost.
- Changing a type: anything → text always works; text → number/boolean/select/date only if every value converts; others are refused. A type change drops the field's unique rules.
- A field used by a formula or a unique rule can't be deleted or renamed until those are changed.
- Never name fields id, created_at or updated_at; names starting with a digit can't be used in formulas.

### Calculated fields
config.formula (≤ 500 characters) on ${CALCULATED_FIELD_TYPES.join(', ')} fields; worked out by the server and stored, so filters, sorting, totals and exports use them. Values sent for them are ignored.
- Field names (not labels), and link.field to look one level through a link field. No system fields, no a.b.c.
- Text, select, link and date values are text (dates compare as "YYYY-MM-DD"); + with text joins; - * / % on text or dates is refused; no date arithmetic or date functions exist.
- A runtime error gives an empty value (no message); x / 0 gives 0; a chain of about 12 or more operands (a + b + c + …) is too deep and gives empty — use sum(range("a", "l")) or sum(a, b, c, …).
- max(range(…)) and min(range(…)) give 0 (lists aren't flattened there); sum, avg, count and countTrue do flatten.
- Recalculated when a record is saved, when the formula changes (whole entity), after an import, and when a linked record changes. Not after reordering fields (range() follows field order) or deleting a linked record.
- Checked on save: syntax, unknown names, loops ("a → b → a"), lookups through a field that isn't a link.

### Duplicate rules
PUT /schema/entities/:id/unique-rules { expectedVersion, rules: [{ id?, fields: [field ids, 1–5] }] } replaces the whole list (keep existing rules' ids). Refused if current records already break a rule (the message names them). Empty values never clash, and text compares with case. A one-field "unique" set at creation gives a database error on conflict, so prefer a one-field unique rule.

### Links between entities
A reference field is the link. POST /schema/relations only adds a database constraint (what happens on delete: RESTRICT, CASCADE, SET NULL) to an existing link field; it creates no field. Without it, deleting a target record leaves dangling ids.`;

export const recordsChapter = () => `## How records work
- Bodies use field names: { "title": "…", "machine": "<linked record id>" }. Field ids are refused; id, created_at and updated_at are ignored (records can't be backdated); calculated fields are ignored.
- Values: text must be text; numbers as numbers or numeric text; boolean true/false; date "YYYY-MM-DD" (or "YYYY-MM"); date and time as ISO; select = the option's value; link = the target record's id; null clears. "" fails for numbers and selects.
- Errors come back per field ({ errors: { field: message } }); PATCH sends only the fields to change (sending a read-only field is refused).
- Reading: numbers come back as text ("12.50"). GET /entities/:entityId/records: filter[field][op]=value (field by name or id; filter[a,b][contains]=x matches any of them; at most 10 filters), sort=a,-b, limit (≤ 100, default 50). Paging uses cursor=<nextCursor> from the reply; offset is ignored. count=true adds the total.
- Operators by field type: ${filterOps()}. isNull=true means empty, anything else means filled; filter[done]=false misses empty booleans.
- GET /entities/:entityId/aggregate: op count | sum | avg | min | max, field, groupBy (one field; no system fields, no date buckets; a link groups by record id), groupLimit ≤ 50. min/max on dates aren't useful here.
- Importing files is done by people (Data Entities > Import Data / New from Excel); the assistant can't upload files into records.
- Proposals have no rollback: if change 3 fails, changes 1–2 stay. Order changes so each needs only earlier ones.`;
