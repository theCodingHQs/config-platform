/**
 * Excel formulas for the highlight rules the designer offers but a template keeps only as a formula:
 * text, date-period, duplicate/unique, top/bottom and above/below-average rules. Each is relative to
 * the range's top-left cell, as Excel's own rules are, so the exported file highlights the same cells.
 */
import { colIndexToLetters, type A1Range } from "./a1-ref";

const quote = (text: unknown) => `"${String(text ?? "").replace(/"/g, '""')}"`;

/** "B2": the cell each rule's formula is written for */
export const topLeftRef = (range: A1Range) => `${colIndexToLetters(range.startColumn)}${range.startRow + 1}`;

/** "$B$2:$B$20": the whole range, fixed, for COUNTIF/LARGE/AVERAGE over it */
export const absoluteRef = (range: A1Range) =>
  `$${colIndexToLetters(range.startColumn)}$${range.startRow + 1}:$${colIndexToLetters(range.endColumn)}$${range.endRow + 1}`;

const COMPARE: Record<string, string> = {
  equal: "=",
  notEqual: "<>",
  greaterThan: ">",
  greaterThanOrEqual: ">=",
  lessThan: "<",
  lessThanOrEqual: "<=",
};

export function textRuleFormula(operator: string, value: unknown, cell: string): string | null {
  const v = quote(value);
  switch (operator) {
    case "containsText":
      return `NOT(ISERROR(SEARCH(${v},${cell})))`;
    case "notContainsText":
      return `ISERROR(SEARCH(${v},${cell}))`;
    case "beginsWith":
      return `LEFT(${cell},LEN(${v}))=${v}`;
    case "endsWith":
      return `RIGHT(${cell},LEN(${v}))=${v}`;
    case "equal":
      return `${cell}=${v}`;
    case "notEqual":
      return `${cell}<>${v}`;
    case "containsBlanks":
      return `LEN(TRIM(${cell}))=0`;
    case "notContainsBlanks":
      return `LEN(TRIM(${cell}))>0`;
    case "containsErrors":
      return `ISERROR(${cell})`;
    case "notContainsErrors":
      return `NOT(ISERROR(${cell}))`;
    default:
      return null;
  }
}

/** Excel's own formulas for its "A date occurring…" rules */
export function timePeriodFormula(operator: string, cell: string): string | null {
  const day = `FLOOR(${cell},1)`;
  switch (operator) {
    case "today":
      return `${day}=TODAY()`;
    case "yesterday":
      return `${day}=TODAY()-1`;
    case "tomorrow":
      return `${day}=TODAY()+1`;
    case "last7Days":
      return `AND(TODAY()-${day}<=6,${day}<=TODAY())`;
    case "thisMonth":
      return `AND(MONTH(${cell})=MONTH(TODAY()),YEAR(${cell})=YEAR(TODAY()))`;
    case "lastMonth":
      return `AND(MONTH(${cell})=MONTH(EDATE(TODAY(),-1)),YEAR(${cell})=YEAR(EDATE(TODAY(),-1)))`;
    case "nextMonth":
      return `AND(MONTH(${cell})=MONTH(EDATE(TODAY(),1)),YEAR(${cell})=YEAR(EDATE(TODAY(),1)))`;
    case "thisWeek":
      return `AND(TODAY()-${day}<=WEEKDAY(TODAY())-1,${day}-TODAY()<=7-WEEKDAY(TODAY()))`;
    case "lastWeek":
      return `AND(TODAY()-${day}>=WEEKDAY(TODAY()),TODAY()-${day}<WEEKDAY(TODAY())+7)`;
    case "nextWeek":
      return `AND(${day}-TODAY()>7-WEEKDAY(TODAY()),${day}-TODAY()<15-WEEKDAY(TODAY()))`;
    default:
      return null;
  }
}

/** The formula for a Univer highlight rule that has no template rule of its own, or null */
export function highlightRuleFormula(rule: any, range: A1Range): string | null {
  const cell = topLeftRef(range);
  const all = absoluteRef(range);
  switch (rule?.subType) {
    case "text":
      return textRuleFormula(rule.operator, rule.value, cell);
    case "timePeriod":
      return timePeriodFormula(rule.operator, cell);
    case "duplicateValues":
      return `AND(${cell}<>"",COUNTIF(${all},${cell})>1)`;
    case "uniqueValues":
      return `AND(${cell}<>"",COUNTIF(${all},${cell})=1)`;
    case "average": {
      const op = COMPARE[rule.operator] ?? ">";
      return `${cell}${op}AVERAGE(${all})`;
    }
    case "rank": {
      const n = Math.max(1, Number(rule.value) || 10);
      const count = rule.isPercent ? `MAX(1,ROUNDDOWN(COUNT(${all})*${n}/100,0))` : `MIN(${n},COUNT(${all}))`;
      return rule.isBottom ? `${cell}<=SMALL(${all},${count})` : `${cell}>=LARGE(${all},${count})`;
    }
    default:
      return null;
  }
}
