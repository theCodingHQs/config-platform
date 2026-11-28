/**
 * Converts standard CSS / Hex colors (#RRGGBB or #RGB) to Excel 8-character ARGB format ('FFRRGGBB').
 */
export function hexToArgb(hex?: string): string | undefined {
  if (!hex) return undefined;
  let clean = hex.replace(/^#/, '').trim();
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (clean.length === 6) {
    return `FF${clean.toUpperCase()}`;
  }
  if (clean.length === 8) {
    return clean.toUpperCase();
  }
  return undefined;
}
