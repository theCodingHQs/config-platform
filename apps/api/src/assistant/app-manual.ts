/**
 * The app's how-to manual for the assistant, one topic at a time: where things are in Studio and
 * the steps. Reading a topic also gives the handbook chapters behind it (handbook/), which say how
 * things really work. Lists that the code defines (field types, formula functions, page blocks,
 * connection kinds, roles) come from the code, so the manual can't fall behind.
 */
import {
  ActionTypeSchema,
  CALCULATED_FIELD_TYPES,
  FieldTypeSchema,
  FILTER_OPS_BY_FIELD_TYPE,
  FORMULA_FUNCTION_NAMES,
  LIVE_CONNECTION_KINDS,
  NodeTypeSchema,
  PageRoleSchema,
} from '@config-platform/schema';
import type { ApiArea } from './api-catalog.js';
import { handbookFor } from './handbook/index.js';

const list =(items: readonly string[]) => [...new Set(items)].join(', ');


export const MANUAL_TOPICS = {
  overview: () => `The app lets a team build its own business apps without code. Everything is set up in Studio:
- Data Entities: the tables (like sheets) and their fields. Records are the rows.
- Pages: the screens people use to enter, find and see records.
- Export Templates: Excel or CSV reports made from records.
- Report Schedules: email an export template automatically, e.g. every Monday.
- Live: data streaming in from machines and other systems, as "tags".
- Visuals: animated drawings driven by live tags, shown on pages.
- Permissions: what each role may see and change.
- Theme and Settings: colours, layout, dates, email.
Roles, from most to least rights: ${list(PageRoleSchema.options)}. Building in Studio needs builder or higher.`,

  entities: () => `An entity is a table; each field has a name (used in formulas and filters) and a label (shown on screen).
Field types: ${list(FieldTypeSchema.options)}. "select" has a fixed list of options; "reference" links each record to a record of another entity (a link field).
A field can be required, and can be a calculated field (see topic calculated-fields).
Steps:
- New entity: Studio > Data Entities > "+ Create Entity".
- New field: Studio > Data Entities > choose the entity > "+ Add Field" > choose the type, enter the label > "Add Field".
- A new entity from a spreadsheet: Data Entities > "New from Excel" (the import wizard matches columns to fields and can create the fields).
- Records into an existing entity: choose the entity > "Import Data".
- Duplicate prevention: choose the entity > "Prevent duplicates": field combinations no two records may share (e.g. Machine + Month).
Deleting a field or an entity deletes its data too; that can't be undone.
Filters by field type: ${Object.entries(FILTER_OPS_BY_FIELD_TYPE)
    .filter(([type]) => (FieldTypeSchema.options as readonly string[]).includes(type))
    .map(([type, ops]) => `${type}: ${ops.join(' ')}`)
    .join('; ')}.`,

  'calculated-fields': () => `A calculated field's value comes from a formula over the record's other fields instead of being typed in. The server works it out again on every save, when the formula changes, and when a linked record changes.
It can produce: ${list(CALCULATED_FIELD_TYPES)} (a yes/no field is boolean).
Steps: Studio > Data Entities > choose the entity > "+ Add Field" > choose a number, text or yes/no type > under "Value" choose "Calculated" (instead of "Entered by people") > type the formula (the editor lists the fields to insert) > "Add Field". An existing field is changed the same way from its edit button.
Formulas use field names (not labels), numbers, "text in quotes", + - * /, comparisons (> < >= <= == !=), && || and !.
Functions: ${list(FORMULA_FUNCTION_NAMES)}.
Examples: total = quantity * unit_price; status_text = if(done, "Done", "Open"); filled = countTrue(range("check_01", "check_10")); owner_name = owner.name (owner is a link field; name is a field of the linked entity, called a lookup).`,

  pages: () => `Pages are screens built in Studio > Pages with the page builder, by placing blocks. A new page: Studio > Pages > "+ Create Page"; "Page settings" holds its name, icon, width and roles.
Blocks: ${list(NodeTypeSchema.options)}.
A table, form, details, stat or chart block reads records from an entity through its data source (with filters and sorting). A "visual" block shows a Visuals drawing; an "exportButton" downloads an export template.
Buttons run actions: ${list(ActionTypeSchema.options)}.
Every page has a draft and a published version: changes are made to the draft and people only see them after Publish. Each page can be limited to some roles, and is placed in the navigation (folders) on the left.`,

  'export-templates': () => `Export templates (Studio > Export Templates) turn records into files people download or get by email. A new one: Studio > Export Templates > "New Template" (choose the entity, then a table or a layout starter).
Two kinds:
- Table: a list of columns from one entity, as Excel or CSV.
- Layout (designed in the grid designer, like an Excel sheet): you place headings, cells and charts; datasets fill regions of the sheet with records. A dataset has filters, sorting, a row limit, and can group (e.g. by day, week or month) with totals such as count, sum and average. Reports can ask for parameters (e.g. a date range) when they are made.
Layouts also support highlight rules, colour scales, data bars and icon sets (conditional formatting), formulas and charts, and an automatic or custom file name.
Starter layouts: Summary report, Register, Daily checklist.
Export templates can be sent by email on a timetable (see topic report-schedules).`,

  'report-schedules': () => `A report schedule (Studio > Export Templates > Report emails) emails an export template automatically.
It has: which export template, when (daily, on weekdays, weekly on one day, or monthly, at a time of day), recipients, subject and message, and values for the report's parameters (dates can be relative: today, yesterday, the start of this or last week or month).
Emails need an email service, set up under Settings (or for the whole server under Platform).`,

  live: () => `Live (Studio > Live) brings in data from machines and other systems as it happens.
A connection is one source. Kinds: ${list(LIVE_CONNECTION_KINDS)}. "http-push" gives a device an address and a token to send data to; "simulator" makes test data.
Each message becomes tags: named values such as line1.speed (dots group them). The latest value of each tag is kept, with its time and quality.
Live rules write a record when a tag changes (e.g. log every stop of a machine); they can't detect missing data or send alarms.
For machines on a separate factory network, the edge agent runs inside that network and forwards the data.`,

  visuals: () => `Visuals (Studio > Visuals) are animated 2.5D drawings of lines, plants and equipment, shown on pages with the "visual" block.
A drawing is made of shapes, ready-made parts and symbols. A symbol is a reusable drawing with inputs (number, text, yes/no, colour) that each placed copy fills in; built-in symbols (machine, gauge, tank, pump, stack light, value box, station, carrier) come with the app.
Any property (a level, a colour, text, position) can be an expression using live tags, e.g. live.line1.speed > 0, so the drawing moves with the real data. Values can glide smoothly to their new value.
Effects: blink, pulse, spin, flow, shake, switched on by rules.
Problems in a drawing (an unknown tag, a broken expression) appear next to the setting in the Visuals editor.`,

  permissions: () => `Permissions (Studio > Permissions) are set per role.
Per entity: read, create, update, delete (and export). Defaults: viewer reads; editor reads, creates, updates and deletes; builder, admin and owner may do everything.
Per field: hidden (the role never sees it, even through filters or exports) or read-only.
Per page: which roles may open it.
Roles: ${list(PageRoleSchema.options)}.`,
} satisfies Record<string, () => string>;

export type ManualTopic = keyof typeof MANUAL_TOPICS;
export const MANUAL_TOPIC_NAMES = Object.keys(MANUAL_TOPICS) as ManualTopic[];

/** The handbook areas that explain each topic in depth (how it really works, and the traps) */
const DEEPER: Partial<Record<ManualTopic, ApiArea[]>> = {
  entities: ['entities', 'records'],
  'calculated-fields': ['entities'],
  pages: ['pages'],
  'export-templates': ['export-templates'],
  'report-schedules': ['report-schedules'],
  live: ['live'],
  visuals: ['visuals'],
  permissions: ['permissions', 'members'],
};

/** A topic's steps in Studio, followed by the handbook chapters behind it */
export function readManual(topic: string): string {
  const read = (MANUAL_TOPICS as Record<string, () => string>)[topic];
  if (!read) return `No topic "${topic}". Topics: ${MANUAL_TOPIC_NAMES.join(', ')}.`;
  return [read(), ...(DEEPER[topic as ManualTopic] ?? []).map(handbookFor)].join('\n\n');
}
