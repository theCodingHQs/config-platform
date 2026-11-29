/**
 * Daily checklist: one row per record (by its name) and a box for each day of the month. Ticked
 * in Excel (or typed 1) on the days an item meets its target; the target is one number at the
 * top. Every count, percentage and chart is a formula or a range chart over the boxes, so they
 * update as boxes are ticked, in the designer and in Excel. The rows come from your records when
 * exported; the boxes are filled in afterwards.
 *
 * Layout (0-based rows): 0-1 title, 2-4 figure cards, 6-17 charts, 19 week bands, 20 header,
 * 21 the item row (one per record at export), 22 done per day, 23 % of items per day.
 */
import type { GridExportTemplateDefinition } from '../export-template-grid.js';
import type { GridChartDefinition } from '../chart-spec.js';
import { planStarter, type StarterEntityInput } from './starter-fields.js';
import { BOX, CARD_TONES, PALETTE, SheetBuilder, a1, colLetter, font, headerStyle, rangeA1, titleRows } from './starter-sheet.js';

const SHEET_ID = 'sheet_checklist';
const DAYS = 31;
const ITEM_COL = 0;
const DONE_COL = 1;
const FIRST_DAY = 2; // C
const LAST_DAY = FIRST_DAY + DAYS - 1; // AG
const PCT_COL = LAST_DAY + 1; // AH
const LAST_COL = PCT_COL;
const DATA_LABEL_COL = LAST_COL + 2; // AJ: the two cells behind the donut
const DATA_VALUE_COL = DATA_LABEL_COL + 1;

const CARD_ROW = 2; // labels; values on row 3, captions on row 4
const CHART_TOP = 6;
const CHART_BOTTOM = 17;
const WEEK_ROW = 19;
const HEADER_ROW = 20;
const ITEM_ROW = 21;
const DONE_ROW = 22;
const PCT_ROW = 23;

const WEEK_COLORS = ['#F43F5E', '#8B5CF6', '#0EA5E9', '#F59E0B', '#10B981'];
const TICK = '#10B981';

/** Card spans across the 34 columns: items | target | done | completion */
const CARDS = [
  { c1: 0, c2: 1 },
  { c1: 2, c2: 10 },
  { c1: 11, c2: 21 },
  { c1: 22, c2: LAST_COL },
];
const ITEMS_CELL = a1(CARD_ROW + 1, CARDS[0].c1, true); // $A$4
const TARGET_CELL = a1(CARD_ROW + 1, CARDS[1].c1, true); // $C$4
const DONE_CELL = a1(CARD_ROW + 1, CARDS[2].c1, true); // $L$4

export function buildDailyChecklist(entity: StarterEntityInput): GridExportTemplateDefinition {
  const plan = planStarter(entity);
  const itemField = plan.title ?? plan.category ?? plan.table[0] ?? { id: 'id', name: 'id', label: 'Record', type: 'text' };
  const sb = new SheetBuilder();
  const center = { horizontal: 'center' as const, vertical: 'middle' as const };
  const itemRow1 = ITEM_ROW + 1;

  titleRows(sb, LAST_COL, `${plan.entityLabel.toUpperCase()} DAILY CHECKLIST`, {
    value: `Tick a box on each day an item meets its target (or type 1). Set the target days at the top; totals, percentages and charts update as you tick, in Excel too.`,
  });

  // Figure cards. The target is the one number to type; the rest are formulas over the boxes.
  const cards = [
    { label: 'ITEMS', formula: `COUNTA(${rangeA1(ITEM_ROW, ITEM_COL, ITEM_ROW, ITEM_COL)})`, numFmt: '0', caption: `${plan.entityLabel} listed` },
    { label: 'TARGET DAYS PER ITEM', value: 22, numFmt: '0', caption: 'type your own number here' },
    { label: 'DAYS ON TARGET', formula: `SUM(${rangeA1(ITEM_ROW, DONE_COL, ITEM_ROW, DONE_COL)})`, numFmt: '#,##0', caption: 'boxes ticked' },
    { label: 'COMPLETION', formula: `IF(${ITEMS_CELL}*${TARGET_CELL}>0,MIN(1,ROUND(${DONE_CELL}/(${ITEMS_CELL}*${TARGET_CELL}),3)),0)`, numFmt: '0.0%', caption: 'of the target days met' },
  ];
  cards.forEach((card, i) => {
    const { c1, c2 } = CARDS[i];
    const tone = CARD_TONES[i];
    const editable = card.formula === undefined;
    sb.band(CARD_ROW, c1, c2, { value: card.label, style: { font: font(9, PALETTE.muted, { bold: true }), fill: { fgColor: tone.bg }, alignment: center } });
    sb.band(CARD_ROW + 1, c1, c2, {
      value: card.value ?? 0,
      ...(card.formula ? { formula: card.formula } : {}),
      numFmt: card.numFmt,
      style: {
        font: font(18, tone.color, { bold: true }),
        fill: { fgColor: editable ? PALETTE.white : tone.bg },
        alignment: center,
        // The cell to type in looks like an input
        ...(editable ? { border: { top: { style: 'dashed', color: tone.color }, bottom: { style: 'dashed', color: tone.color }, left: { style: 'dashed', color: tone.color }, right: { style: 'dashed', color: tone.color } } } : {}),
      },
    });
    sb.band(CARD_ROW + 2, c1, c2, { value: card.caption, style: { font: font(8, PALETTE.faint), fill: { fgColor: tone.bg }, alignment: center } });
  });
  sb.height(CARD_ROW, 18);
  sb.height(CARD_ROW + 1, 32);
  sb.height(CARD_ROW + 2, 16);
  sb.height(5, 10);

  // Week bands and header
  for (let w = 0; w < 5; w++) {
    const c1 = FIRST_DAY + w * 7;
    sb.band(WEEK_ROW, c1, Math.min(c1 + 6, LAST_DAY), {
      value: `WEEK ${w + 1}`,
      style: { font: font(9, WEEK_COLORS[w], { bold: true }), alignment: center, border: { bottom: { style: 'medium', color: WEEK_COLORS[w] } } },
    });
  }
  sb.set(HEADER_ROW, ITEM_COL, { value: itemField.label.toUpperCase(), style: headerStyle('left') });
  sb.set(HEADER_ROW, DONE_COL, { value: 'DONE', style: headerStyle('center') });
  for (let d = 0; d < DAYS; d++) sb.set(HEADER_ROW, FIRST_DAY + d, { value: d + 1, style: headerStyle('center') });
  sb.set(HEADER_ROW, PCT_COL, { value: '% OF TARGET', style: headerStyle('center') });

  // The item row: the name from the record, a box per day, and the row's formulas
  const cell = (color: string, bold = false) => ({ font: font(10, color, { bold }), fill: { fgColor: PALETTE.white }, alignment: center, border: BOX });
  sb.set(ITEM_ROW, ITEM_COL, { value: '', style: { ...cell(PALETTE.navy, true), alignment: { horizontal: 'left', vertical: 'middle' } } });
  sb.set(ITEM_ROW, DONE_COL, { value: 0, formula: `SUM(${colLetter(FIRST_DAY)}${itemRow1}:${colLetter(LAST_DAY)}${itemRow1})`, numFmt: '0', style: cell(PALETTE.green, true) });
  for (let d = 0; d < DAYS; d++) sb.set(ITEM_ROW, FIRST_DAY + d, { value: '', style: cell(TICK, true) });
  sb.set(ITEM_ROW, PCT_COL, { value: 0, formula: `IF(${TARGET_CELL}>0,MIN(1,ROUND(${colLetter(DONE_COL)}${itemRow1}/${TARGET_CELL},2)),0)`, numFmt: '0%', style: cell(PALETTE.violet, true) });

  // Per day: how many items were on target, and that as a % of the items
  const summary = (row: number, label: string) =>
    sb.set(row, ITEM_COL, { value: label, style: { font: font(9, PALETTE.slate, { bold: true }), fill: { fgColor: PALETTE.band }, alignment: { horizontal: 'left', vertical: 'middle' } } });
  summary(DONE_ROW, 'ON TARGET (ITEMS)');
  summary(PCT_ROW, '% OF ITEMS');
  sb.set(DONE_ROW, DONE_COL, { value: 0, formula: `SUM(${rangeA1(ITEM_ROW, DONE_COL, ITEM_ROW, DONE_COL)})`, numFmt: '0', style: { font: font(9, PALETTE.navy, { bold: true }), fill: { fgColor: PALETTE.band }, alignment: center } });
  sb.set(PCT_ROW, DONE_COL, { style: { fill: { fgColor: PALETTE.band } } });
  for (let d = 0; d < DAYS; d++) {
    const col = FIRST_DAY + d;
    sb.set(DONE_ROW, col, { value: 0, formula: `SUM(${rangeA1(ITEM_ROW, col, ITEM_ROW, col)})`, numFmt: '0', style: { font: font(9, PALETTE.navy, { bold: true }), fill: { fgColor: PALETTE.band }, alignment: center } });
    sb.set(PCT_ROW, col, { value: 0, formula: `IF(${ITEMS_CELL}>0,ROUND(${a1(DONE_ROW, col)}*100/${ITEMS_CELL},0),0)`, numFmt: '0', style: { font: font(8, PALETTE.muted), alignment: center } });
  }
  sb.set(DONE_ROW, PCT_COL, { style: { fill: { fgColor: PALETTE.band } } });

  // The donut's two cells, above the item rows so growing rows never move them
  sb.set(1, DATA_LABEL_COL, { value: 'CHART DATA', style: headerStyle('left') });
  sb.set(1, DATA_VALUE_COL, { value: '', style: headerStyle('center') });
  sb.set(2, DATA_LABEL_COL, { value: 'On target', style: { font: font(9, PALETTE.slate), border: BOX } });
  sb.set(2, DATA_VALUE_COL, { value: 0, formula: DONE_CELL.replace(/\$/g, ''), numFmt: '0', style: { font: font(9, PALETTE.slate, { bold: true }), border: BOX } });
  sb.set(3, DATA_LABEL_COL, { value: 'Still to do', style: { font: font(9, PALETTE.slate), border: BOX } });
  sb.set(3, DATA_VALUE_COL, { value: 0, formula: `MAX(0,${ITEMS_CELL}*${TARGET_CELL}-${DONE_CELL})`, numFmt: '0', style: { font: font(9, PALETTE.slate, { bold: true }), border: BOX } });

  const charts: GridChartDefinition[] = [
    {
      id: 'chart_daily_pct',
      title: '% of items on target per day',
      type: 'area',
      source: {
        kind: 'range',
        sheetId: SHEET_ID,
        categoryRange: rangeA1(HEADER_ROW, FIRST_DAY, HEADER_ROW, LAST_DAY),
        series: [{ name: '% of items', range: rangeA1(PCT_ROW, FIRST_DAY, PCT_ROW, LAST_DAY), color: TICK }],
      },
      anchor: { sheetId: SHEET_ID, startRow: CHART_TOP, endRow: CHART_BOTTOM, startCol: 0, endCol: 21 },
      options: { legend: false, yAxisTitle: '% of items' },
    },
    {
      id: 'chart_progress',
      title: 'Target days met',
      type: 'donut',
      source: {
        kind: 'range',
        sheetId: SHEET_ID,
        categoryRange: rangeA1(2, DATA_LABEL_COL, 3, DATA_LABEL_COL),
        series: [{ name: 'Days', range: rangeA1(2, DATA_VALUE_COL, 3, DATA_VALUE_COL), color: TICK }],
      },
      anchor: { sheetId: SHEET_ID, startRow: CHART_TOP, endRow: CHART_BOTTOM, startCol: 22, endCol: LAST_COL },
      options: { legend: true, sliceColors: [TICK, '#CBD5E1'] },
    },
  ];

  sb.width(ITEM_COL, 180);
  sb.width(DONE_COL, 54);
  for (let c = FIRST_DAY; c <= LAST_DAY; c++) sb.width(c, 30);
  sb.width(PCT_COL, 86);
  sb.width(LAST_COL + 1, 20);
  sb.width(DATA_LABEL_COL, 90);
  sb.width(DATA_VALUE_COL, 60);
  for (let r = CHART_TOP; r <= CHART_BOTTOM; r++) sb.height(r, 22);
  sb.height(CHART_BOTTOM + 1, 12);
  sb.height(WEEK_ROW, 20);
  sb.height(HEADER_ROW, 24);
  sb.height(ITEM_ROW, 24);

  return {
    kind: 'grid',
    version: 1,
    schemaVersion: 3,
    parameters: [],
    datasets: [
      {
        id: 'ds_items',
        name: `${plan.entityLabel} (by ${itemField.label})`,
        source: { baseEntityId: plan.entityId, joins: [] },
        fields: [{ id: 'item', name: itemField.label, fieldPath: itemField.name }],
        filters: [],
        sort: [{ fieldPath: itemField.name, direction: 'asc' }],
        groupBy: [],
        aggregates: [],
        having: [],
      },
    ],
    charts,
    sheets: [
      {
        id: SHEET_ID,
        name: 'Checklist',
        order: 0,
        freezePanes: { rowSplit: ITEM_ROW, colSplit: 1 },
        rowHeights: sb.rowHeights,
        colWidths: sb.colWidths,
        merges: sb.merges,
        cells: sb.cells,
        regions: [
          {
            id: 'reg_items',
            datasetId: 'ds_items',
            displayLabel: plan.entityLabel,
            startRow: ITEM_ROW,
            endRow: ITEM_ROW,
            startCol: 0,
            endCol: LAST_COL,
            columns: [{ col: ITEM_COL, fieldId: 'item', displayLabel: itemField.label }],
          },
        ],
        conditionalFormats: [
          // How far each item is toward its target, red to green, and a bar for its days done
          {
            ref: rangeA1(ITEM_ROW, PCT_COL, ITEM_ROW, PCT_COL),
            type: 'colorScale',
            colorScale: { cfvo: [{ type: 'num', value: 0, color: '#F8696B' }, { type: 'num', value: 0.5, color: '#FFEB84' }, { type: 'num', value: 1, color: '#63BE7B' }] },
          },
          {
            ref: rangeA1(ITEM_ROW, DONE_COL, ITEM_ROW, DONE_COL),
            type: 'dataBar',
            dataBar: { min: { type: 'num', value: 0 }, max: { type: 'formula', value: TARGET_CELL }, color: '#34D399', gradient: false, showValue: true },
          },
        ],
        dataValidations: [{ id: 'dv_checklist_days', ref: rangeA1(ITEM_ROW, FIRST_DAY, ITEM_ROW, LAST_DAY), type: 'checkbox', checkedValue: 1, uncheckedValue: 0 }],
      },
    ],
    filenameExpression: '',
    pdf: { mode: 'table' },
  };
}
