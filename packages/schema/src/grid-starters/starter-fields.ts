/**
 * What a starter layout builds on: from an entity's fields, the one that names a record, the one
 * that groups records, the number worth totalling, the date that places a record in time, and the
 * columns worth listing. Every starter uses the same choices, and the designer can show them.
 */

export interface StarterEntityInput {
  id: string;
  name: string;
  label?: string;
  columns?: Array<{ id: string; name: string; type?: string; label?: string; config?: Record<string, unknown> }>;
  fields?: Array<{ id: string; name: string; type?: string; label?: string; config?: Record<string, unknown> }>;
}

export interface StarterField {
  id: string;
  /** The path a dataset uses for it */
  name: string;
  label: string;
  type: string;
  /** A date field that holds a time too (or Created) */
  dateTime?: boolean;
  /** Decimal places a number field keeps, when it says */
  scale?: number;
}

export interface StarterPlan {
  entityId: string;
  entityLabel: string;
  entityName: string;
  /** Names a record in a list: "Name", "Code", the first text field */
  title?: StarterField;
  /** Groups records: a choice field, or a text field such as Status, Type or Area */
  category?: StarterField;
  /** The number worth totalling: Quantity, Hours, Amount… */
  amount?: StarterField;
  /** Places a record in time: a date field, or when it was created */
  date: StarterField;
  /** Up to eight columns for a list, most telling first */
  table: StarterField[];
}

const SYSTEM_FIELDS = new Set(['id', 'created_at', 'updated_at', 'deleted_at', 'tenant_id']);
const TITLE_PATTERN = /name|title|code|number|\bno\b|label|subject|item|asset|tag/i;
const CATEGORY_PATTERN = /status|state|stage|priority|category|type|kind|class|group|area|zone|line|shift|team|department|location|site|result|outcome|reason|owner|assignee/i;
const AMOUNT_PATTERN = /qty|quantity|amount|total|count|units|output|produced|value|cost|price|hours|duration|minutes|weight|volume|score/i;
const DATE_PATTERN = /date|day|when|on$|time/i;

/** Created, the date every record has */
const CREATED: StarterField = { id: 'created_at', name: 'created_at', label: 'Created', type: 'date', dateTime: true };

const NUMBER_TYPES = new Set(['number', 'integer', 'decimal', 'float', 'currency']);
const DATE_TIME_TYPES = new Set(['datetime', 'timestamp']);

function toStarterField(f: NonNullable<StarterEntityInput['fields']>[number]): StarterField {
  const raw = (f.type || 'text').toLowerCase();
  const config = f.config || {};
  const scale = typeof config.scale === 'number' ? config.scale : undefined;
  // Other names for a number or a date and time (imported or older metadata) count as those
  const type = NUMBER_TYPES.has(raw) ? 'number' : DATE_TIME_TYPES.has(raw) ? 'date' : raw;
  const dateTime = DATE_TIME_TYPES.has(raw) || (type === 'date' && Boolean(config.includeTime));
  return {
    id: f.id,
    name: f.name,
    label: f.label || f.name,
    type,
    ...(dateTime ? { dateTime: true } : {}),
    ...(scale !== undefined ? { scale } : {}),
  };
}

const prefer = (fields: StarterField[], pattern: RegExp) => fields.find((f) => pattern.test(f.name) || pattern.test(f.label)) ?? fields[0];

export function planStarter(entity: StarterEntityInput): StarterPlan {
  const fields = (entity.columns || entity.fields || [])
    .filter((f) => f?.name && !SYSTEM_FIELDS.has(f.name.toLowerCase()))
    .map(toStarterField);
  const texts = fields.filter((f) => f.type === 'text');
  const numbers = fields.filter((f) => f.type === 'number');
  const dates = fields.filter((f) => f.type === 'date');

  const title = prefer(texts.filter((f) => !CATEGORY_PATTERN.test(f.name) || TITLE_PATTERN.test(f.name)), TITLE_PATTERN) ?? texts[0];
  const category =
    fields.find((f) => f.type === 'select') ??
    texts.find((f) => f !== title && CATEGORY_PATTERN.test(`${f.name} ${f.label}`));
  const amount = prefer(numbers, AMOUNT_PATTERN);
  const date = prefer(dates.filter((f) => !/updated|modified/i.test(f.name)), DATE_PATTERN) ?? CREATED;

  // A list reads best as: what it is, its group, when, how much, then the rest. Reference fields
  // hold the other record's id, which says nothing in a report, so they are left out.
  // Other choice fields (Status beside Type) say more than free text, so they come before it
  const choices = fields.filter((f) => f.type === 'select' || f.type === 'boolean');
  const ordered = [title, category, date, amount, ...choices, ...numbers, ...dates, ...texts, ...fields.filter((f) => f.type !== 'reference')];
  const table: StarterField[] = [];
  for (const f of ordered) {
    if (f && f.type !== 'reference' && !table.some((t) => t.id === f.id)) table.push(f);
  }

  return {
    entityId: entity.id,
    entityLabel: entity.label || entity.name || 'Records',
    entityName: entity.name || 'records',
    ...(title ? { title } : {}),
    ...(category ? { category } : {}),
    ...(amount ? { amount } : {}),
    date,
    table: table.slice(0, 8),
  };
}

/** The Excel number format for a field's values; dates are left to the reader's regional format */
export function starterNumFmt(field: StarterField): string | undefined {
  // A known number of decimals is shown exactly; otherwise General ("#,##0.##" leaves "12." in Excel)
  if (field.type === 'number') return field.scale === undefined ? 'General' : field.scale > 0 ? `#,##0.${'0'.repeat(field.scale)}` : '#,##0';
  if (field.type === 'date' && field.dateTime) return 'yyyy-mm-dd hh:mm';
  return undefined;
}
