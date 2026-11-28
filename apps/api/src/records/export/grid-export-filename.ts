/**
 * A grid template's download name. The setting is plain text with optional placeholders —
 * "Daily output {{ date }}", "{{ template.name }} {{ params.line }}" — and left empty the file is
 * named after the template. Older templates kept a quoted literal ("production_target_tracker").
 */
import { evaluatePropValue } from '@config-platform/schema';
import { sanitizeFilename } from './export-sanitizer.js';

/** Names the designer filled in by itself before it had a file name setting: not chosen by anyone */
const PLACEHOLDER_NAMES = new Set(['budget_report', 'budget_export']);

export interface GridFilenameContext {
  templateName?: string;
  entityName?: string;
  entityLabel?: string;
  /** The values the export was run with, by parameter name or id */
  parameters?: Record<string, unknown>;
  now?: Date;
}

export function evaluateGridExportFilename(setting: string | undefined | null, context: GridFilenameContext): string {
  const fallback = context.templateName?.trim() || 'grid_export';
  let text = (setting ?? '').trim();
  const quoted = /^"(.*)"$/s.exec(text);
  if (quoted) text = quoted[1].replace(/""/g, '"').trim();
  if (!text || PLACEHOLDER_NAMES.has(text)) return sanitizeFilename(fallback, 'grid_export', 'xlsx');
  if (!text.includes('{{')) return sanitizeFilename(text, fallback, 'xlsx');

  const now = context.now ?? new Date();
  const scope = {
    template: { name: context.templateName || '' },
    entity: { name: context.entityName || '', label: context.entityLabel || context.entityName || '' },
    params: context.parameters || {},
    date: now.toISOString().slice(0, 10),
    month: now.toISOString().slice(0, 7),
    timestamp: now.getTime(),
  };
  try {
    const result = evaluatePropValue(text, scope as any);
    // A placeholder that doesn't evaluate would otherwise leave "[Error: …]" in the name
    if (result.error || result.value === undefined || result.value === null || String(result.value).trim() === '') {
      return sanitizeFilename(fallback, 'grid_export', 'xlsx');
    }
    return sanitizeFilename(String(result.value), fallback, 'xlsx');
  } catch {
    return sanitizeFilename(fallback, 'grid_export', 'xlsx');
  }
}
