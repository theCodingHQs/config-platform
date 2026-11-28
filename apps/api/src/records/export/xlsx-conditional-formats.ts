/**
 * Writes a grid sheet's conditional formats into the Excel worksheet: icon sets, colour scales,
 * data bars and highlight rules (cell value or formula), in the template's priority order.
 */
import type ExcelJS from 'exceljs';
import type { GridCellStyle, GridConditionalFormatRule } from '@config-platform/schema';
import { hexToArgb } from './excel-colors.js';

type Cfvo = { type: string; value?: unknown };

const DEFAULT_ICON_THRESHOLDS: Cfvo[] = [
  { type: 'percent', value: 0 },
  { type: 'percent', value: 33 },
  { type: 'percent', value: 67 },
];

/** A threshold as Excel keeps it: formulas without "=", numbers as numbers */
function toExcelCfvo(v: Cfvo): { type: any; value?: any } {
  if (v.type === 'min' || v.type === 'max') return { type: v.type };
  if (v.type === 'formula') return { type: 'formula', value: String(v.value ?? '').replace(/^=/, '') };
  return { type: v.type, value: Number(v.value ?? 0) };
}

const color = (hex: string | undefined) => {
  const argb = hexToArgb(hex);
  return argb ? { argb } : undefined;
};

/**
 * A highlight style as an Excel differential format. A solid fill is given as its bgColor: that is
 * the colour Excel paints for a conditional format (fgColor would be ignored).
 */
export function toDxfStyle(style: GridCellStyle | undefined): Partial<ExcelJS.Style> | undefined {
  if (!style) return undefined;
  const out: Partial<ExcelJS.Style> = {};
  const font: Partial<ExcelJS.Font> = {};
  if (style.font?.color) font.color = color(style.font.color);
  if (style.font?.bold) font.bold = true;
  if (style.font?.italic) font.italic = true;
  if (style.font?.underline) font.underline = true;
  if (style.font?.strike) font.strike = true;
  if (Object.keys(font).length) out.font = font as ExcelJS.Font;
  const fill = color(style.fill?.fgColor);
  if (fill) out.fill = { type: 'pattern', pattern: 'solid', bgColor: fill };
  return Object.keys(out).length ? out : undefined;
}

function toExcelRule(cf: GridConditionalFormatRule, priority: number): ExcelJS.ConditionalFormattingRule | null {
  switch (cf.type) {
    case 'iconSet':
      return {
        type: 'iconSet',
        priority,
        iconSet: (cf.iconSet?.iconSet || '3TrafficLights1') as any,
        reverse: Boolean(cf.iconSet?.reverse),
        showValue: cf.iconSet?.showValue !== false,
        cfvo: (cf.iconSet?.cfvo?.length ? cf.iconSet.cfvo : DEFAULT_ICON_THRESHOLDS).map(toExcelCfvo),
      };
    case 'colorScale':
      if (!cf.colorScale?.cfvo?.length) return null;
      return {
        type: 'colorScale',
        priority,
        cfvo: cf.colorScale.cfvo.map(toExcelCfvo),
        color: cf.colorScale.cfvo.map((p) => color(p.color) ?? { argb: 'FFFFFFFF' }),
      };
    case 'dataBar':
      if (!cf.dataBar) return null;
      return {
        type: 'dataBar',
        priority,
        gradient: cf.dataBar.gradient !== false,
        showValue: cf.dataBar.showValue !== false,
        cfvo: [toExcelCfvo(cf.dataBar.min), toExcelCfvo(cf.dataBar.max)],
        // Not in ExcelJS's types, but written: the bar colour and (Excel 2010+) the negative bar colour
        ...({
          color: color(cf.dataBar.color),
          ...(cf.dataBar.negativeColor
            ? { negativeFillColor: color(cf.dataBar.negativeColor), negativeBarColorSameAsPositive: false }
            : {}),
        } as any),
      };
    case 'cellIs':
      if (!cf.cellIs?.formulae?.length) return null;
      return {
        type: 'cellIs',
        priority,
        operator: cf.cellIs.operator as any,
        formulae: cf.cellIs.formulae.map((f) => String(f).replace(/^=/, '')),
        style: toDxfStyle(cf.cellIs.style),
      };
    case 'expression':
      if (!cf.expression?.formula) return null;
      return {
        type: 'expression',
        priority,
        formulae: [cf.expression.formula.replace(/^=/, '')],
        style: toDxfStyle(cf.expression.style),
      };
    default:
      return null;
  }
}

export function addConditionalFormats(ws: ExcelJS.Worksheet, rules: GridConditionalFormatRule[] = []): void {
  rules.forEach((cf, index) => {
    // The first rule has the highest priority, as in the designer's list
    const rule = toExcelRule(cf, index + 1);
    if (rule && cf.ref) ws.addConditionalFormatting({ ref: cf.ref, rules: [rule] });
  });
}
