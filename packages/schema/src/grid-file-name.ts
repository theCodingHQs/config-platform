/**
 * A grid template's file name setting as a person reads it. Older templates kept a quoted literal
 * ("daily_report"), and the old starter layouts filled one in by themselves
 * ("orders_executive_report", "production_target_tracker"…): nobody chose those, so they count as
 * not set and the file is named after the template, as it always was.
 */

const AUTOMATIC_NAMES = new Set(['budget_report', 'budget_export', 'production_target_tracker', 'personal_monthly_budget']);
const AUTOMATIC_PATTERN = /^[a-z0-9_]+_(executive|operations|financial|audit)_report$/;

export function isAutomaticGridFileName(text: string): boolean {
  const t = text.trim();
  return AUTOMATIC_NAMES.has(t) || AUTOMATIC_PATTERN.test(t);
}

/** The setting's text: unquoted, and empty when it was filled in automatically. Not trimmed (it's an input's value). */
export function gridFileNameText(value: string | undefined | null): string {
  const raw = value ?? '';
  const quoted = /^\s*"(.*)"\s*$/s.exec(raw);
  const text = quoted ? quoted[1].replace(/""/g, '"') : raw;
  return isAutomaticGridFileName(text) ? '' : text;
}
