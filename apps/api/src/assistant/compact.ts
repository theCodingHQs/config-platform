/**
 * Shrinks an API answer before the brain reads it. A small model holds only a few pages of text
 * at once, and internal details (storage names, layout blobs) only distract it.
 */

/** Keys that are internal or huge and never help answer a question */
const DROP_KEYS = new Set([
  'physicalTableName',
  'physicalColumnName',
  'tenantId',
  'version',
  'position',
  'isPrimary',
  'snapshot',
  'workbook',
  'styles',
  'resources',
  'layoutProps',
  'style',
  'theme',
  'icon',
]);

export interface CompactOptions {
  /** Deepest level kept; deeper objects become "…" */
  depth?: number;
  /** Most items kept from any list */
  items?: number;
  /** Longest text kept */
  text?: number;
}

export function compactValue(value: unknown, options: CompactOptions = {}, level = 0): unknown {
  const { depth = 5, items = 25, text = 300 } = options;
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > text ? `${value.slice(0, text)}…` : value;
  if (typeof value !== 'object') return value;
  if (level >= depth) return '…';
  if (Array.isArray(value)) {
    const kept = value.slice(0, items).map((v) => compactValue(v, options, level + 1));
    return value.length > items ? [...kept, `…and ${value.length - items} more`] : kept;
  }
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (DROP_KEYS.has(key) || v === null || v === undefined || v === '') continue;
    if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[key] = compactValue(v, options, level + 1);
  }
  return out;
}

/** JSON text for the brain, cut at `maxChars` with a note that there was more */
export function compactJson(value: unknown, maxChars = 6000, options?: CompactOptions): string {
  const json = JSON.stringify(compactValue(value, options));
  return json.length > maxChars ? `${json.slice(0, maxChars)}… (cut short: ask about one item for its details)` : json;
}
