/**
 * Summary report: the key figures for a period, a breakdown table (each group's records, share and
 * totals, with data bars), and two charts, by group and over time. The period is From/To, asked
 * for when exporting or filled from the calendar by a report email.
 *
 * Layout (0-based rows): 0-1 title, 3-5 figure cards, 7-20 charts, 22 section title, 23 header,
 * 24-31 breakdown rows (grow at export), 32 totals.
 */
import type { GridChartDefinition } from '../chart-spec.js';
import type {
  GridConditionalFormatRule,
  GridDatasetAggregate,
  GridDatasetDefinition,
  GridDatasetGroupBy,
  GridExportTemplateDefinition,
} from '../export-template-grid.js';
import { planStarter, starterNumFmt, type StarterEntityInput, type StarterPlan } from './starter-fields.js';
import {
  PALETTE,
  PERIOD_PARAMETERS,
  SheetBuilder,
  a1,
  bodyStyle,
  figureCards,
  headerStyle,
  periodFilters,
  periodSubtitle,
  rangeA1,
  sectionTitle,
  titleRows,
  totalStyle,
  type FigureCard,
} from './starter-sheet.js';

const SHEET_ID = 'sheet_summary';
const LAST_COL = 7;
const CARD_ROW = 3; // label; values on row 4
const CHART_TOP = 7;
const CHART_BOTTOM = 20;
const SECTION_ROW = 22;
const HEADER_ROW = 23;
const FIRST_ROW = 24;
const ROWS = 8;
const LAST_ROW = FIRST_ROW + ROWS - 1;
const TOTAL_ROW = LAST_ROW + 1;

/** The card values sit on row 4: Records in A5, the amount total in C5 (cards are two columns wide) */
const RECORDS_CELL = a1(CARD_ROW + 1, 0, true);
const TOTAL_CELL = a1(CARD_ROW + 1, 2, true);

function aggregatesFor(plan: StarterPlan): GridDatasetAggregate[] {
  return [
    { id: 'agg_records', name: 'Records', fn: 'count' },
    ...(plan.amount
      ? [
          { id: 'agg_total', name: `Total ${plan.amount.label}`, fn: 'sum' as const, fieldPath: plan.amount.name },
          { id: 'agg_average', name: `Average ${plan.amount.label}`, fn: 'avg' as const, fieldPath: plan.amount.name },
        ]
      : []),
  ];
}

export function buildSummaryReport(entity: StarterEntityInput): GridExportTemplateDefinition {
  const plan = planStarter(entity);
  const { amount, category, date } = plan;
  const filters = periodFilters(date.name);
  const base = { source: { baseEntityId: plan.entityId, joins: [] }, fields: [], having: [] };

  // The breakdown groups by the category, or by month when the entity has none
  const groupBy: GridDatasetGroupBy = category ? { fieldPath: category.name } : { fieldPath: date.name, dateBucket: 'month' };
  const groupLabel = category ? category.label : `Month (${date.label})`;
  const datasets: GridDatasetDefinition[] = [
    {
      ...base,
      id: 'ds_totals',
      name: 'Totals for the period',
      filters,
      sort: [],
      groupBy: [],
      aggregates: [...aggregatesFor(plan), { id: 'agg_latest', name: `Latest ${date.label}`, fn: 'max', fieldPath: date.name }],
    },
    {
      ...base,
      id: 'ds_groups',
      name: `By ${groupLabel}`,
      filters,
      sort: [category ? { fieldPath: 'agg_records', direction: 'desc' } : { fieldPath: date.name, direction: 'asc' }],
      groupBy: [groupBy],
      aggregates: aggregatesFor(plan),
    },
    {
      ...base,
      id: 'ds_trend',
      name: `Per week (${date.label})`,
      filters,
      sort: [{ fieldPath: date.name, direction: 'asc' }],
      groupBy: [{ fieldPath: date.name, dateBucket: 'week' }],
      aggregates: aggregatesFor(plan),
    },
  ];
  if (category) {
    datasets.push({ ...datasets[1], id: 'ds_top_groups', name: `Top 10 by ${category.label} (chart)`, limit: 10 });
  }

  const sb = new SheetBuilder();
  titleRows(sb, LAST_COL, `${plan.entityLabel.toUpperCase()} SUMMARY`, periodSubtitle(date.label));
  sb.height(2, 8);

  // Figure cards: the first two are fixed (their cells feed the share columns), then the most telling of the rest
  const cards: FigureCard[] = [
    { label: 'Records', value: { value: 0, binding: { datasetId: 'ds_totals', aggregateId: 'agg_records', displayLabel: 'Records' }, numFmt: '#,##0' }, caption: 'in the period' },
  ];
  if (amount) {
    const fmt = starterNumFmt(amount);
    cards.push(
      { label: `Total ${amount.label}`, value: { value: 0, binding: { datasetId: 'ds_totals', aggregateId: 'agg_total', displayLabel: `Total ${amount.label}` }, numFmt: fmt }, caption: `sum of ${amount.label}` },
      { label: `Average ${amount.label}`, value: { value: 0, binding: { datasetId: 'ds_totals', aggregateId: 'agg_average', displayLabel: `Average ${amount.label}` }, numFmt: '#,##0.0' }, caption: 'per record' },
    );
  }
  if (category) {
    cards.push({ label: `Top ${category.label}`, value: { value: '', binding: { datasetId: 'ds_groups', fieldId: category.name, displayLabel: `Top ${category.label}` } }, caption: 'the group with most records' });
  }
  cards.push({
    label: `Latest ${date.label}`,
    value: { value: '', binding: { datasetId: 'ds_totals', aggregateId: 'agg_latest', displayLabel: `Latest ${date.label}` }, ...(date.dateTime ? { numFmt: 'yyyy-mm-dd hh:mm' } : {}) },
    caption: 'most recent record',
  });
  figureCards(sb, CARD_ROW, cards.slice(0, 4));
  sb.height(6, 10);

  // Breakdown table
  sectionTitle(sb, SECTION_ROW, 0, LAST_COL, `Breakdown by ${groupLabel}`);
  sb.height(SECTION_ROW, 24);
  const columns: Array<{ header: string; fieldId?: string; formula?: (row1: number) => string; numFmt?: string; align: 'left' | 'right'; color?: string; bold?: boolean }> = [
    { header: groupLabel, fieldId: groupBy.fieldPath, align: 'left', bold: true },
    { header: 'Records', fieldId: 'agg_records', numFmt: '#,##0', align: 'right' },
    { header: 'Share of records', formula: (r) => `IF(${RECORDS_CELL}>0,B${r}/${RECORDS_CELL},0)`, numFmt: '0.0%', align: 'right', color: PALETTE.muted },
  ];
  if (amount) {
    columns.push(
      { header: `Total ${amount.label}`, fieldId: 'agg_total', numFmt: starterNumFmt(amount), align: 'right' },
      { header: `Share of ${amount.label}`, formula: (r) => `IF(${TOTAL_CELL}>0,D${r}/${TOTAL_CELL},0)`, numFmt: '0.0%', align: 'right', color: PALETTE.muted },
      { header: `Average ${amount.label}`, fieldId: 'agg_average', numFmt: '#,##0.0', align: 'right' },
    );
  }
  const tableLast = columns.length - 1;
  columns.forEach((col, c) => {
    sb.set(HEADER_ROW, c, { value: col.header, style: headerStyle(col.align) });
    sb.set(FIRST_ROW, c, {
      value: col.formula ? 0 : '',
      ...(col.formula ? { formula: col.formula(FIRST_ROW + 1) } : {}),
      ...(col.numFmt ? { numFmt: col.numFmt } : {}),
      style: bodyStyle(col.align, col.color, col.bold),
    });
    for (let r = FIRST_ROW + 1; r <= LAST_ROW; r++) sb.set(r, c, { style: bodyStyle(col.align) });
  });
  sb.height(HEADER_ROW, 34);
  for (let r = FIRST_ROW; r <= LAST_ROW; r++) sb.height(r, 22);

  // Totals: sums grow with the breakdown rows; the average is the total over all records
  const sumOf = (c: number) => `SUM(${rangeA1(FIRST_ROW, c, LAST_ROW, c)})`;
  columns.forEach((col, c) => {
    const totals: Record<string, string> = { agg_records: sumOf(c), agg_total: sumOf(c) };
    let formula = col.fieldId ? totals[col.fieldId] : col.formula ? sumOf(c) : undefined;
    // MAX(B33:B33,0) reads the count as a number: while the designer shows placeholder text,
    // Univer's SUM of text is the text "0", which compares as more than 0 (and then divides by it)
    const records = rangeA1(TOTAL_ROW, 1, TOTAL_ROW, 1);
    if (col.fieldId === 'agg_average') formula = `IF(MAX(${records},0)>0,${a1(TOTAL_ROW, 3)}/MAX(${records},1),0)`;
    sb.set(TOTAL_ROW, c, c === 0 ? { value: 'Total', style: totalStyle('left') } : { value: 0, ...(formula ? { formula } : {}), ...(col.numFmt ? { numFmt: col.numFmt } : {}), style: totalStyle('right') });
  });
  sb.height(TOTAL_ROW, 24);

  // Columns: the group column wide, the rest even
  sb.width(0, 190);
  for (let c = 1; c <= LAST_COL; c++) sb.width(c, 118);

  // Data bars make the breakdown readable at a glance; they grow with the rows
  const bar = (col: number, color: string): GridConditionalFormatRule => ({
    ref: rangeA1(FIRST_ROW, col, LAST_ROW, col),
    type: 'dataBar',
    dataBar: { min: { type: 'num', value: 0 }, max: { type: 'max' }, color, gradient: false, showValue: true },
  });
  const conditionalFormats = [bar(1, PALETTE.bar), ...(amount ? [bar(3, '#10B981')] : [])];

  // Charts: by group (top 10) and over time, side by side; one wide trend when there's no group
  const trendAgg = amount ? { id: 'agg_total', name: `Total ${amount.label}` } : { id: 'agg_records', name: 'Records' };
  const charts: GridChartDefinition[] = [];
  if (category) {
    charts.push({
      id: 'chart_by_group',
      title: `Records by ${category.label} (top 10)`,
      type: 'bar',
      source: { kind: 'dataset', datasetId: 'ds_top_groups', category: category.name, series: [{ aggregateId: 'agg_records', name: 'Records', color: PALETTE.bar }] },
      anchor: { sheetId: SHEET_ID, startRow: CHART_TOP, endRow: CHART_BOTTOM, startCol: 0, endCol: 3 },
      options: { legend: false },
    });
  }
  charts.push({
    id: 'chart_trend',
    title: `${trendAgg.name} per week`,
    type: 'area',
    source: { kind: 'dataset', datasetId: 'ds_trend', category: date.name, series: [{ aggregateId: trendAgg.id, name: trendAgg.name, color: '#10B981' }] },
    anchor: { sheetId: SHEET_ID, startRow: CHART_TOP, endRow: CHART_BOTTOM, startCol: category ? 4 : 0, endCol: LAST_COL },
    options: { legend: false, smooth: true },
  });
  for (let r = CHART_TOP; r <= CHART_BOTTOM; r++) sb.height(r, 20);
  sb.height(CHART_BOTTOM + 1, 12);

  return {
    kind: 'grid',
    version: 1,
    schemaVersion: 3,
    parameters: PERIOD_PARAMETERS,
    datasets,
    charts,
    sheets: [
      {
        id: SHEET_ID,
        name: 'Summary',
        order: 0,
        rowHeights: sb.rowHeights,
        colWidths: sb.colWidths,
        merges: sb.merges,
        cells: sb.cells,
        regions: [
          {
            id: 'reg_breakdown',
            datasetId: 'ds_groups',
            displayLabel: `Breakdown by ${groupLabel}`,
            startRow: FIRST_ROW,
            endRow: LAST_ROW,
            startCol: 0,
            endCol: tableLast,
            columns: columns.flatMap((col, c) => (col.fieldId ? [{ col: c, fieldId: col.fieldId, displayLabel: col.header }] : [])),
          },
        ],
        conditionalFormats,
      },
    ],
    // Empty: the file is named after the template
    filenameExpression: '',
    pdf: { mode: 'table' },
  };
}
