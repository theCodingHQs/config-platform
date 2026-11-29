/**
 * Register: every record of the period in a clean list, newest first, with the key figures above
 * it, totals under the number columns and a data bar on the main number. Prints and filters well.
 *
 * Layout (0-based rows): 0-1 title, 3-5 figure cards, 7 header, 8-17 records (grow at export), 18 totals.
 */
import type { GridConditionalFormatRule, GridDatasetDefinition, GridExportTemplateDefinition } from '../export-template-grid.js';
import { planStarter, starterNumFmt, type StarterEntityInput } from './starter-fields.js';
import {
  PALETTE,
  PERIOD_PARAMETERS,
  SheetBuilder,
  bodyStyle,
  figureCards,
  headerStyle,
  periodFilters,
  periodSubtitle,
  rangeA1,
  titleRows,
  totalStyle,
  type FigureCard,
} from './starter-sheet.js';

const SHEET_ID = 'sheet_register';
const CARD_ROW = 3;
const HEADER_ROW = 7;
const FIRST_ROW = 8;
const ROWS = 10;
const LAST_ROW = FIRST_ROW + ROWS - 1;
const TOTAL_ROW = LAST_ROW + 1;

export function buildRegisterReport(entity: StarterEntityInput): GridExportTemplateDefinition {
  const plan = planStarter(entity);
  const { amount, date } = plan;
  const columns = plan.table.length ? plan.table : [date];
  // Wide enough for the title and three figure cards even when the list has few columns
  const lastCol = Math.max(columns.length - 1, 5);
  const filters = periodFilters(date.name);

  const datasets: GridDatasetDefinition[] = [
    {
      id: 'ds_register',
      name: `${plan.entityLabel} (newest first)`,
      source: { baseEntityId: plan.entityId, joins: [] },
      fields: columns.map((f) => ({ id: f.id, name: f.label, fieldPath: f.name, ...(f.id !== f.name ? { fieldId: f.id } : {}) })),
      filters,
      sort: [{ fieldPath: date.name, direction: 'desc' }],
      groupBy: [],
      aggregates: [],
      having: [],
    },
    {
      id: 'ds_totals',
      name: 'Totals for the period',
      source: { baseEntityId: plan.entityId, joins: [] },
      fields: [],
      filters,
      sort: [],
      groupBy: [],
      aggregates: [
        { id: 'agg_records', name: 'Records', fn: 'count' },
        ...(amount ? [{ id: 'agg_total', name: `Total ${amount.label}`, fn: 'sum' as const, fieldPath: amount.name }] : []),
        { id: 'agg_first', name: `First ${date.label}`, fn: 'min', fieldPath: date.name },
        { id: 'agg_latest', name: `Latest ${date.label}`, fn: 'max', fieldPath: date.name },
      ],
      having: [],
    },
  ];

  const sb = new SheetBuilder();
  titleRows(sb, lastCol, `${plan.entityLabel.toUpperCase()} REGISTER`, periodSubtitle(date.label));
  sb.height(2, 8);

  const dateFmt = date.dateTime ? { numFmt: 'yyyy-mm-dd hh:mm' } : {};
  const cards: FigureCard[] = [
    { label: 'Records', value: { value: 0, binding: { datasetId: 'ds_totals', aggregateId: 'agg_records', displayLabel: 'Records' }, numFmt: '#,##0' }, caption: 'in this list' },
    ...(amount
      ? [{ label: `Total ${amount.label}`, value: { value: 0, binding: { datasetId: 'ds_totals', aggregateId: 'agg_total', displayLabel: `Total ${amount.label}` }, numFmt: starterNumFmt(amount) }, caption: `sum of ${amount.label}` }]
      : []),
    { label: `First ${date.label}`, value: { value: '', binding: { datasetId: 'ds_totals', aggregateId: 'agg_first', displayLabel: `First ${date.label}` }, ...dateFmt }, caption: 'earliest record' },
    { label: `Latest ${date.label}`, value: { value: '', binding: { datasetId: 'ds_totals', aggregateId: 'agg_latest', displayLabel: `Latest ${date.label}` }, ...dateFmt }, caption: 'most recent record' },
  ];
  figureCards(sb, CARD_ROW, cards.slice(0, Math.floor((lastCol + 1) / 2)));
  sb.height(6, 10);

  // Header, the template row and the rows it grows into
  columns.forEach((f, c) => {
    const align = f.type === 'number' ? 'right' : 'left';
    const fmt = starterNumFmt(f);
    sb.set(HEADER_ROW, c, { value: f.label, style: headerStyle(align) });
    sb.set(FIRST_ROW, c, { value: '', ...(fmt ? { numFmt: fmt } : {}), style: bodyStyle(align, PALETTE.header, c === 0) });
    for (let r = FIRST_ROW + 1; r <= LAST_ROW; r++) sb.set(r, c, { style: bodyStyle(align) });
    sb.width(c, c === 0 ? 190 : f.type === 'number' ? 100 : 130);
  });
  for (let c = columns.length; c <= lastCol; c++) sb.width(c, 100);
  sb.height(HEADER_ROW, 34);
  for (let r = FIRST_ROW; r <= LAST_ROW; r++) sb.height(r, 21);

  // Totals: a sum under every number column, growing with the list
  columns.forEach((f, c) => {
    if (c === 0 && f.type !== 'number') {
      sb.set(TOTAL_ROW, c, { value: 'Total', style: totalStyle('left') });
    } else if (f.type === 'number') {
      sb.set(TOTAL_ROW, c, { value: 0, formula: `SUM(${rangeA1(FIRST_ROW, c, LAST_ROW, c)})`, numFmt: starterNumFmt(f), style: totalStyle('right') });
    } else {
      sb.set(TOTAL_ROW, c, { value: '', style: totalStyle('left') });
    }
  });
  sb.height(TOTAL_ROW, 24);

  const amountCol = amount ? columns.findIndex((f) => f.id === amount.id) : -1;
  const conditionalFormats: GridConditionalFormatRule[] =
    amountCol >= 0
      ? [{ ref: rangeA1(FIRST_ROW, amountCol, LAST_ROW, amountCol), type: 'dataBar', dataBar: { min: { type: 'num', value: 0 }, max: { type: 'max' }, color: PALETTE.bar, gradient: false, showValue: true } }]
      : [];

  return {
    kind: 'grid',
    version: 1,
    schemaVersion: 3,
    parameters: PERIOD_PARAMETERS,
    datasets,
    charts: [],
    sheets: [
      {
        id: SHEET_ID,
        name: 'Register',
        order: 0,
        // Scrolling a long list keeps the title, figures and column names in view
        freezePanes: { rowSplit: FIRST_ROW, colSplit: 0 },
        rowHeights: sb.rowHeights,
        colWidths: sb.colWidths,
        merges: sb.merges,
        cells: sb.cells,
        regions: [
          {
            id: 'reg_records',
            datasetId: 'ds_register',
            displayLabel: plan.entityLabel,
            startRow: FIRST_ROW,
            endRow: LAST_ROW,
            startCol: 0,
            endCol: columns.length - 1,
            columns: columns.map((f, c) => ({ col: c, fieldId: f.id, displayLabel: f.label })),
          },
        ],
        conditionalFormats,
      },
    ],
    filenameExpression: '',
    pdf: { mode: 'table' },
  };
}
