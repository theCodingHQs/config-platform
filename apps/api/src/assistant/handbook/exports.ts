/**
 * The export templates and report emails chapters: how files are really made (apps/api/src/records/
 * export, reports) and the traps. Lists come from the code.
 */
import {
  ALLOWED_FORMULA_FUNCTIONS,
  ChartTypeSchema,
  GridDatasetAggregateFnSchema,
  GridDatasetFilterOpSchema,
  GridDatasetTimeBucketSchema,
  GridParameterTypeSchema,
  RELATIVE_DATE_TOKENS,
  REPORT_SCHEDULE_FREQUENCIES,
} from '@config-platform/schema';

const list = (items: readonly string[]) => items.join(', ');

export const exportsChapter = () => `## How export templates work
### Which kind
- "simple": one entity's records as a flat Excel sheet or CSV (one sheet "Export", no styling). PDF isn't available.
- "grid": a designed Excel workbook (xlsx only) with sheets, cells, datasets, charts and highlights. Start from an Excel starter whenever it fits, then adjust.
- A body needs "kind". Templates have no expectedVersion: PUT replaces the whole draft (read it first). Publish after every change — downloads and report emails use the published version.
- Downloading needs read and export rights on the entity (and on every dataset entity); hidden fields anywhere in a grid template make the download fail.
- The assistant can't preview or test-render a file; send-now really emails people.

### Simple drafts
- columns[].fieldId must be the field id (a name gives an empty column); id, created_at, updated_at work by name. Link fields export the linked record's display value.
- format does something only for boolean_yes_no, date_locale and datetime_iso (date-time fields lose their time otherwise).
- defaultFilters [{ fieldId, op, value }] with ops eq neq gt gte lt lte contains in isNull (isNull: true = empty, false = filled); an unknown field drops the filter silently, exporting everything. No parameters in simple templates.
- Keep includeHeader true for Excel (false writes empty rows). fileName is an expression: "Orders_" + date, or {{ template.name }}_{{ date }}.

### Grid layouts
- Addresses: cell keys "row:col" counted from 0; merges, region bounds, chart anchors, rowHeights and colWidths count from 0 too; formulas, highlight refs, chart ranges and checkbox refs use A1 (from 1). Never put $ in a ref or range string (charts, highlights and checkboxes using it are dropped silently); $ is fine inside formulas.
- Sheet names: unique, ≤ 31 characters, none of * ? : \\ / [ ].
- A cell: value (text, number, true/false), formula, numFmt (Excel format code), style (font name/size/bold/italic/underline/color, fill.fgColor, alignment, borders thin/medium/thick/dotted/hair/dashed/double), binding. "YYYY-MM-DD" text becomes a real date; date-times show as dates unless numFmt is e.g. "yyyy-mm-dd hh:mm". Text starting with = + - @ is written as text.
- {{ }} in a cell's value is printed as-is; only binding is worked out: { datasetId, aggregateId } or { datasetId, fieldId } (the dataset's first row), { parameterId }, or an expression such as "Generated {{ date.today }}" / params.from. Scope: user.email/role, date.today and date.now (UTC), params.
- Formulas may use only ${list(ALLOWED_FORMULA_FUNCTIONS)} (no IFERROR, AND, OR, TODAY…). Excel recalculates on open.
- Checkboxes: sheet.dataValidations [{ ref, type: "checkbox", checkedValue 1, uncheckedValue 0 }].

### Datasets (the records a layout shows)
- source.baseEntityId (any entity) and up to 4 joins { id, name, referenceFieldId, targetEntityId, joinType left | inner }. A link field without a join gives the raw record id: join the target and use "joinName.field".
- fields [{ id, name, fieldPath, expression? }], filters [{ fieldPath, operator, value | parameterId }] with operators ${list(GridDatasetFilterOpSchema.options)} (between takes [from, to]; an empty value or parameter means "any"; date-time fields compared with YYYY-MM-DD compare whole days in the workspace time zone).
- Grouped (groupBy [{ fieldPath, dateBucket? }] with buckets ${list(GridDatasetTimeBucketSchema.options)}): one row per group; only groupBy paths and aggregates are output, keyed by the groupBy fieldPath and aggregate id; plain fields are ignored. Week labels are the Monday.
- aggregates [{ id, fn, fieldPath? }] with fn ${list(GridDatasetAggregateFnSchema.options)} (count without a field counts rows). Aggregates only = one totals row.
- sort: in grouped mode only an aggregate id or a groupBy path; otherwise an entity field path. limit caps rows, but more than 10,000 matching records fails even with a small limit — filter first.
- Regions place a dataset in a sheet: { id, datasetId, startRow, endRow, startCol, endCol, columns: [{ col (the sheet column), fieldId (dataset field id, groupBy path or aggregate id) }] }.
  - Only the first region of each sheet fills with records.
  - The region's first row is the template row (its styles, numFmts and formulas repeat for every record).
  - Extra records insert rows and move everything below down; any other cell or merge in the region's rows is removed, so put side tables above or below.
  - Totals under a region: SUM(C9:C18) from the region's first to last row grows with it.
  - Region rows get light zebra fills that override your fill.

### Parameters, highlights, charts, file names
- parameters [{ id, name, label?, type: ${list(GridParameterTypeSchema.options)}, required, defaultValue? }]. The download asks for unset ones; "" overrides a default and skips its filter. Relative dates like "@today" don't work in a template's defaultValue (only in report emails).
- conditionalFormats on a sheet (first has priority): { ref "E12:E21", type cellIs | expression | colorScale | dataBar | iconSet, … }; cellIs operators equal, notEqual, greaterThan(OrEqual), lessThan(OrEqual), between, notBetween with formulae; styles use font colour/bold/italic and fill.fgColor. For 4- or 5-icon sets give that many cfvo thresholds.
- charts (≤ 20): { id, title, type: ${list(ChartTypeSchema.options)}, source, anchor: { sheetId, startRow, endRow, startCol, endCol }, options }. source { kind: "range", sheetId, categoryRange, series: [{ name, range }] } becomes a live Excel chart (pie/donut use the first series); { kind: "dataset", datasetId, category, series: [{ aggregateId | fieldId }] } becomes a picture made with the parameters' defaults (not the values chosen at download) — bucket dates in the dataset's groupBy.
- fileName: text with {{ template.name }}, {{ entity.name }}, {{ entity.label }}, {{ params.<name> }}, {{ date }}, {{ month }}, {{ timestamp }} (dates in UTC; params only hold values sent, not defaults).`;

export const reportsChapter = () => `## How report emails work
- { templateId (a published template), name?, timing, recipients (1–20 email addresses, no account needed), subject?, message? (plain text), parameters { name: value }, enabled }.
- timing: frequency ${list(REPORT_SCHEDULE_FREQUENCIES)} (weekly needs weekday 0 = Sunday … 6; monthly needs dayOfMonth 1–31, clamped to the month's end) and timeOfDay "HH:MM" (24 h) in the workspace time zone.
- Parameter values can be relative dates, worked out at send time in the workspace time zone and week start: ${list(RELATIVE_DATE_TOKENS.map((t) => t.value))}. Nothing else (no "last 7 days"): for a range use two date parameters. Leave a key out to use the template's default.
- Always sends Excel, using the published template. The person who last saved the schedule is the sender and must still be a builder or above; PUT replaces the whole schedule.
- send-now emails the recipients for real (10 per minute) and answers with lastStatus / lastError instead of failing. Without an email service set up (Settings) sending fails; on a test server the email is only logged but shows as "sent".
- Deleting a template leaves its schedules, which then fail.`;
