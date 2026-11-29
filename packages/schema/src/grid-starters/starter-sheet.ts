/**
 * Building blocks shared by the starter layouts: one look (palette, fonts, banner, figure cards,
 * table header), a small sheet builder, and the From/To period every data starter offers.
 */
import type {
  GridCellDefinition,
  GridCellStyle,
  GridDatasetFilter,
  GridMergeRange,
  GridParameterDefinition,
} from '../export-template-grid.js';

export const PALETTE = {
  navy: '#0F172A',
  header: '#1E293B',
  slate: '#334155',
  muted: '#64748B',
  faint: '#94A3B8',
  line: '#E2E8F0',
  soft: '#F8FAFC',
  band: '#F1F5F9',
  white: '#FFFFFF',
  indigo: '#4F46E5',
  indigoBg: '#EEF2FF',
  green: '#047857',
  greenBg: '#ECFDF5',
  amber: '#B45309',
  amberBg: '#FFFBEB',
  violet: '#6D28D9',
  violetBg: '#F5F3FF',
  bar: '#6366F1',
} as const;

/** The card colour pairs, in the order cards are laid out */
export const CARD_TONES: Array<{ color: string; bg: string }> = [
  { color: PALETTE.navy, bg: PALETTE.soft },
  { color: PALETTE.indigo, bg: PALETTE.indigoBg },
  { color: PALETTE.green, bg: PALETTE.greenBg },
  { color: PALETTE.violet, bg: PALETTE.violetBg },
];

export const font = (size: number, color: string, extra: { bold?: boolean; italic?: boolean } = {}) => ({ name: 'Calibri', size, color, ...extra });
const line = { style: 'thin' as const, color: PALETTE.line };
export const BOX: GridCellStyle['border'] = { top: line, bottom: line, left: line, right: line };

export function colLetter(col: number): string {
  let n = col + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - m) / 26);
  }
  return s;
}

/** "B4" for 0-based row 3, column 1; `abs` makes it "$B$4" */
export const a1 = (row: number, col: number, abs = false) => (abs ? `$${colLetter(col)}$${row + 1}` : `${colLetter(col)}${row + 1}`);
export const rangeA1 = (r1: number, c1: number, r2: number, c2: number) => `${a1(r1, c1)}:${a1(r2, c2)}`;

export class SheetBuilder {
  readonly cells: Record<string, GridCellDefinition> = {};
  readonly merges: GridMergeRange[] = [];
  readonly rowHeights: Record<string, number> = {};
  readonly colWidths: Record<string, number> = {};

  set(row: number, col: number, cell: GridCellDefinition): void {
    this.cells[`${row}:${col}`] = cell;
  }

  /** One cell across c1..c2 (merged), its style carried by every cell so borders and fills join */
  band(row: number, c1: number, c2: number, cell: GridCellDefinition): void {
    for (let c = c1; c <= c2; c++) this.set(row, c, c === c1 ? cell : { style: cell.style });
    if (c2 > c1) this.merges.push({ startRow: row, startCol: c1, endRow: row, endCol: c2 });
  }

  height(row: number, px: number): void {
    this.rowHeights[String(row)] = px;
  }

  width(col: number, px: number): void {
    this.colWidths[String(col)] = px;
  }
}

/** Title banner and the line under it */
export function titleRows(sb: SheetBuilder, lastCol: number, title: string, subtitle: GridCellDefinition): void {
  sb.band(0, 0, lastCol, {
    value: title,
    style: { font: font(16, PALETTE.white, { bold: true }), fill: { fgColor: PALETTE.navy }, alignment: { horizontal: 'left', vertical: 'middle' } },
  });
  sb.band(1, 0, lastCol, {
    ...subtitle,
    style: { font: font(9, '#CBD5E1', { italic: true }), fill: { fgColor: PALETTE.header }, alignment: { horizontal: 'left', vertical: 'middle' } },
  });
  sb.height(0, 36);
  sb.height(1, 20);
}

export interface FigureCard {
  label: string;
  /** The value cell: a binding or a formula, with its number format */
  value: GridCellDefinition;
  caption: string;
}

/** Figure cards across rows `row` (label), `row + 1` (value), `row + 2` (caption), each `span` columns wide */
export function figureCards(sb: SheetBuilder, row: number, cards: FigureCard[], span = 2, firstCol = 0): void {
  cards.forEach((card, i) => {
    const tone = CARD_TONES[i % CARD_TONES.length];
    const c1 = firstCol + i * span;
    const c2 = c1 + span - 1;
    const center = { horizontal: 'center' as const, vertical: 'middle' as const };
    sb.band(row, c1, c2, { value: card.label.toUpperCase(), style: { font: font(9, PALETTE.muted, { bold: true }), fill: { fgColor: tone.bg }, alignment: center } });
    sb.band(row + 1, c1, c2, { ...card.value, style: { font: font(18, tone.color, { bold: true }), fill: { fgColor: tone.bg }, alignment: center } });
    sb.band(row + 2, c1, c2, { value: card.caption, style: { font: font(8, PALETTE.faint), fill: { fgColor: tone.bg }, alignment: center } });
  });
  sb.height(row, 18);
  sb.height(row + 1, 32);
  sb.height(row + 2, 16);
}

/** Column names wrap rather than being cut off ("Share of Downtime (hours)") */
export const headerStyle = (horizontal: 'left' | 'center' | 'right' = 'left'): GridCellStyle => ({
  font: font(10, PALETTE.white, { bold: true }),
  fill: { fgColor: PALETTE.header },
  alignment: { horizontal, vertical: 'middle', wrapText: true },
});

export const sectionTitle = (sb: SheetBuilder, row: number, c1: number, c2: number, text: string) =>
  sb.band(row, c1, c2, { value: text.toUpperCase(), style: { font: font(10, PALETTE.slate, { bold: true }), alignment: { horizontal: 'left', vertical: 'bottom' }, border: { bottom: { style: 'medium', color: PALETTE.indigo } } } });

/** A body cell of a table row (the repeating template row); the export bands alternate rows */
export const bodyStyle = (horizontal: 'left' | 'center' | 'right' = 'left', color: string = PALETTE.header, bold = false): GridCellStyle => ({
  font: font(10, color, { bold }),
  fill: { fgColor: PALETTE.white },
  alignment: { horizontal, vertical: 'middle' },
  border: BOX,
});

export const totalStyle = (horizontal: 'left' | 'center' | 'right' = 'left'): GridCellStyle => ({
  font: font(10, PALETTE.navy, { bold: true }),
  fill: { fgColor: PALETTE.band },
  alignment: { horizontal, vertical: 'middle' },
  border: { top: { style: 'medium', color: PALETTE.slate } },
});

// ─── Period ──────────────────────────────────────────────────────────────────

/**
 * From and To: both optional (left blank, there's no limit on that side). Plain dates, so report
 * emails can fill them from the calendar ("Start of this month" to "Today").
 */
export const PERIOD_PARAMETERS: GridParameterDefinition[] = [
  { id: 'p_from', name: 'from', label: 'From', type: 'date', required: false },
  { id: 'p_to', name: 'to', label: 'To', type: 'date', required: false },
];

export const periodFilters = (dateField: string): GridDatasetFilter[] => [
  { fieldPath: dateField, operator: 'gte', parameterId: 'p_from' },
  { fieldPath: dateField, operator: 'lte', parameterId: 'p_to' },
];

/** "Period: 2026-11-01 to 2026-11-30 · Generated 2026-11-29 by someone@…", filled in when exported */
export const periodSubtitle = (dateLabel: string): GridCellDefinition => {
  // The label sits inside a quoted string of the expression
  const label = dateLabel.replace(/["\\{}]/g, '');
  return {
    value: `Period by ${label}: From – To  ·  Generated {{ date.today }}`,
    binding: `{{ ((params.from || params.to) ? "Period by ${label}: " + (params.from || "first record") + " to " + (params.to || "today") : "All dates") + "  ·  Generated " + date.today + (user.email ? " by " + user.email : "") }}`,
  };
};
