/**
 * Conditional formats between a grid template and Univer's conditional-formatting plugin, so rules
 * made in the designer are saved and exported, and a template's rules show (and can be edited) in
 * the designer. Univer-only highlight kinds are kept as the Excel formula that does the same.
 */
import type { GridCellStyle, GridConditionalFormatRule } from "@config-platform/schema";
import { parseA1, toA1, type A1Range } from "./a1-ref";
import { highlightRuleFormula, textRuleFormula, topLeftRef } from "./cf-rule-formulas";

/** Resource key the Univer conditional-formatting plugin loads rules from */
export const UNIVER_CONDITIONAL_FORMATTING_RESOURCE = "SHEET_CONDITIONAL_FORMATTING_PLUGIN";

type Cfvo = { type: string; value?: unknown };
type CellIsOperator = NonNullable<GridConditionalFormatRule["cellIs"]>["operator"];

const CELL_IS_OPERATORS = new Set<string>([
  "equal",
  "notEqual",
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
  "between",
  "notBetween",
]);
const RANGE_OPERATORS = new Set(["between", "notBetween"]);
// Colours written into the spreadsheet (Excel's own defaults), not app styling, so not theme tokens
const hex = (rrggbb: string) => ["#", rrggbb].join("");
const DEFAULT_NEGATIVE_BAR = hex("EF4444");
const DEFAULT_BAR = hex("3B82F6");
const DEFAULT_SCALE_POINT = hex("FFFFFF");

// ─── Pieces: ranges, thresholds, colours, styles ─────────────────────────────

/** "B2:B9 D2:D9" (Excel's space-separated list) → ranges */
const refToRanges = (ref: string) =>
  ref
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(parseA1)
    .filter((r): r is A1Range => r !== null);

const rangesToRef = (ranges: A1Range[]) => ranges.map(toA1).join(" ");

/** Univer's colour picker can return rgb(); templates keep #RRGGBB */
export function toHexColor(color: unknown): string | undefined {
  if (typeof color !== "string" || !color.trim()) return undefined;
  const c = color.trim();
  const rgb = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) return `#${rgb.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${c.slice(1).split("").map((ch) => ch + ch).join("")}`.toUpperCase();
  return c.startsWith("#") ? c.toUpperCase() : c;
}

const toUniverValue = (v: Cfvo | undefined) => {
  if (!v) return { type: "min" };
  if (v.type === "min" || v.type === "max") return { type: v.type };
  if (v.type === "formula") return { type: "formula", value: `=${String(v.value ?? "").replace(/^=/, "")}` };
  return { type: v.type, value: Number(v.value) };
};

const fromUniverValue = (v: Cfvo | undefined): { type: any; value?: unknown } => {
  if (!v) return { type: "min" };
  if (v.type === "min" || v.type === "max") return { type: v.type };
  if (v.type === "formula") return { type: "formula", value: String(v.value ?? "").replace(/^=/, "") };
  return { type: v.type, value: Number(v.value) };
};

function styleToUniver(style: GridCellStyle | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (style?.font?.color) out.cl = { rgb: style.font.color };
  if (style?.fill?.fgColor) out.bg = { rgb: style.fill.fgColor };
  if (style?.font?.bold) out.bl = 1;
  if (style?.font?.italic) out.it = 1;
  if (style?.font?.underline) out.ul = { s: 1 };
  if (style?.font?.strike) out.st = { s: 1 };
  return out;
}

function styleFromUniver(style: any): GridCellStyle | undefined {
  if (!style) return undefined;
  const font: NonNullable<GridCellStyle["font"]> = {};
  const color = toHexColor(style.cl?.rgb);
  if (color) font.color = color;
  if (style.bl === 1) font.bold = true;
  if (style.it === 1) font.italic = true;
  if (style.ul?.s === 1) font.underline = true;
  if (style.st?.s === 1) font.strike = true;
  const fill = toHexColor(style.bg?.rgb);
  const out: GridCellStyle = {};
  if (Object.keys(font).length) out.font = font;
  if (fill) out.fill = { fgColor: fill };
  return Object.keys(out).length ? out : undefined;
}

const isNumber = (s: string) => s.trim() !== "" && Number.isFinite(Number(s));
/** '"Done"' → Done; anything that isn't a single quoted string → null */
const unquote = (s: string) => (/^"(?:[^"]|"")*"$/.test(s.trim()) ? s.trim().slice(1, -1).replace(/""/g, '"') : null);

/** A cell-value rule as a formula, for the comparisons Univer's number rule can't hold (cell references) */
function cellIsFormula(operator: string, formulae: string[], cell: string): string {
  const [a = "0", b = "0"] = formulae;
  const ops: Record<string, string> = { equal: "=", notEqual: "<>", greaterThan: ">", greaterThanOrEqual: ">=", lessThan: "<", lessThanOrEqual: "<=" };
  if (operator === "between") return `AND(${cell}>=${a},${cell}<=${b})`;
  if (operator === "notBetween") return `OR(${cell}<${a},${cell}>${b})`;
  return `${cell}${ops[operator] ?? "="}${a}`;
}

// ─── Grid template → Univer ──────────────────────────────────────────────────

function iconSetToUniver(cf: GridConditionalFormatRule) {
  const set = cf.iconSet!;
  const cfvo: Cfvo[] = set.cfvo?.length ? set.cfvo : [{ type: "percent", value: 0 }, { type: "percent", value: 33 }, { type: "percent", value: 67 }];
  const n = cfvo.length;
  // Excel lists thresholds from the lowest icon up; Univer from the top icon down
  return {
    type: "iconSet",
    isShowValue: set.showValue !== false,
    config: cfvo
      .map((_, k) => {
        const threshold = cfvo[n - 1 - k];
        return {
          operator: k === n - 1 ? "lessThan" : "greaterThanOrEqual",
          value: toUniverValue(threshold),
          iconType: set.iconSet,
          iconId: String(set.reverse ? n - 1 - k : k),
        };
      }),
  };
}

function gridRuleToUniver(cf: GridConditionalFormatRule, ranges: A1Range[]): any | null {
  switch (cf.type) {
    case "iconSet":
      return cf.iconSet ? iconSetToUniver(cf) : null;
    case "colorScale":
      return cf.colorScale
        ? { type: "colorScale", config: cf.colorScale.cfvo.map((c, index) => ({ index, color: c.color, value: toUniverValue(c) })) }
        : null;
    case "dataBar":
      return cf.dataBar
        ? {
            type: "dataBar",
            isShowValue: cf.dataBar.showValue !== false,
            config: {
              min: toUniverValue(cf.dataBar.min),
              max: toUniverValue(cf.dataBar.max),
              isGradient: cf.dataBar.gradient !== false,
              positiveColor: cf.dataBar.color,
              nativeColor: cf.dataBar.negativeColor || DEFAULT_NEGATIVE_BAR,
            },
          }
        : null;
    case "expression":
      return cf.expression
        ? { type: "highlightCell", subType: "formula", value: `=${cf.expression.formula.replace(/^=/, "")}`, style: styleToUniver(cf.expression.style) }
        : null;
    case "cellIs": {
      if (!cf.cellIs) return null;
      const { operator, formulae, style } = cf.cellIs;
      const uStyle = styleToUniver(style);
      const isRange = RANGE_OPERATORS.has(operator);
      const used = isRange ? formulae.slice(0, 2) : formulae.slice(0, 1);
      if (used.length && used.every(isNumber)) {
        return { type: "highlightCell", subType: "number", operator, value: isRange ? used.map(Number) : Number(used[0]), style: uStyle };
      }
      const text = used.length === 1 ? unquote(used[0]) : null;
      if (text !== null && (operator === "equal" || operator === "notEqual")) {
        return { type: "highlightCell", subType: "text", operator, value: text, style: uStyle };
      }
      return { type: "highlightCell", subType: "formula", value: `=${cellIsFormula(operator, formulae, topLeftRef(ranges[0]))}`, style: uStyle };
    }
    default:
      return null;
  }
}

/** A sheet's template rules as Univer rules, in the same priority order */
export function gridToUniverConditionalRules(rules: GridConditionalFormatRule[] = [], sheetId = "sheet"): any[] {
  return rules.flatMap((cf, index) => {
    const ranges = refToRanges(cf.ref);
    const rule = ranges.length ? gridRuleToUniver(cf, ranges) : null;
    return rule ? [{ cfId: `cf_${sheetId}_${index}`, ranges, stopIfTrue: false, rule }] : [];
  });
}

// ─── Univer → grid template ──────────────────────────────────────────────────

function iconSetFromUniver(rule: any, ref: string): GridConditionalFormatRule {
  const config: any[] = rule.config || [];
  const n = config.length;
  const iconSet = config[0]?.iconType && config[0].iconType !== "EMPTY_ICON_TYPE" ? config[0].iconType : "3TrafficLights1";
  return {
    ref,
    type: "iconSet",
    iconSet: {
      // Univer-only sets become the closest Excel one
      iconSet: iconSet === "_5Felling" ? "5Quarters" : iconSet,
      reverse: n > 1 && Number(config[0]?.iconId) === n - 1,
      showValue: rule.isShowValue !== false,
      cfvo: config.map((_, i) => fromUniverValue(config[n - 1 - i]?.value)),
    },
  };
}

function highlightFromUniver(rule: any, ranges: A1Range[], ref: string): GridConditionalFormatRule | null {
  const style = styleFromUniver(rule.style);
  if (rule.subType === "number" && CELL_IS_OPERATORS.has(rule.operator)) {
    const values = Array.isArray(rule.value) ? rule.value : [rule.value ?? 0];
    return { ref, type: "cellIs", cellIs: { operator: rule.operator as CellIsOperator, formulae: values.map((v: unknown) => String(v ?? 0)), style } };
  }
  if (rule.subType === "text" && (rule.operator === "equal" || rule.operator === "notEqual")) {
    const quoted = `"${String(rule.value ?? "").replace(/"/g, '""')}"`;
    return { ref, type: "cellIs", cellIs: { operator: rule.operator, formulae: [quoted], style } };
  }
  const formula =
    rule.subType === "formula"
      ? String(rule.value ?? "").replace(/^=/, "").trim()
      : rule.subType === "text"
        ? textRuleFormula(rule.operator, rule.value, topLeftRef(ranges[0]))
        : highlightRuleFormula(rule, ranges[0]);
  return formula ? { ref, type: "expression", expression: { formula, style } } : null;
}

function univerRuleToGrid(entry: any): GridConditionalFormatRule | null {
  const ranges: A1Range[] = (entry?.ranges || []).filter(Boolean);
  const rule = entry?.rule;
  if (!ranges.length || !rule) return null;
  const ref = rangesToRef(ranges);
  switch (rule.type) {
    case "iconSet":
      return iconSetFromUniver(rule, ref);
    case "colorScale": {
      const points = [...(rule.config || [])].sort((a, b) => a.index - b.index);
      return { ref, type: "colorScale", colorScale: { cfvo: points.map((p) => ({ ...fromUniverValue(p.value), color: toHexColor(p.color) || DEFAULT_SCALE_POINT })) } };
    }
    case "dataBar": {
      const c = rule.config || {};
      return {
        ref,
        type: "dataBar",
        dataBar: {
          min: fromUniverValue(c.min),
          max: fromUniverValue(c.max),
          color: toHexColor(c.positiveColor) || DEFAULT_BAR,
          negativeColor: toHexColor(c.nativeColor),
          gradient: c.isGradient !== false,
          showValue: rule.isShowValue !== false,
        },
      };
    }
    case "highlightCell":
      return highlightFromUniver(rule, ranges, ref);
    default:
      return null;
  }
}

/** Univer's rules for a sheet as template rules, keeping their priority order */
export function univerToGridConditionalRules(rules: any[] = []): GridConditionalFormatRule[] {
  return rules.map(univerRuleToGrid).filter((r): r is GridConditionalFormatRule => r !== null);
}
