/** A1 references ("C21:AG28", "B4") as 0-based Univer row/column ranges */
export interface A1Range {
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

function colLettersToIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function colIndexToLetters(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - m) / 26);
  }
  return s;
}

/** Parses "C21:AG28" / "B4" (optionally sheet-prefixed) into 0-based Univer range coordinates. */
export function parseA1(ref: string): A1Range | null {
  const clean = ref.includes("!") ? ref.split("!").pop()! : ref;
  const m = clean.trim().toUpperCase().replace(/\$/g, "").match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
  if (!m) return null;
  const c1 = colLettersToIndex(m[1]);
  const r1 = parseInt(m[2], 10) - 1;
  const c2 = m[3] ? colLettersToIndex(m[3]) : c1;
  const r2 = m[4] ? parseInt(m[4], 10) - 1 : r1;
  return {
    startRow: Math.min(r1, r2),
    endRow: Math.max(r1, r2),
    startColumn: Math.min(c1, c2),
    endColumn: Math.max(c1, c2),
  };
}

export function toA1(range: A1Range): string {
  const start = `${colIndexToLetters(range.startColumn)}${range.startRow + 1}`;
  const end = `${colIndexToLetters(range.endColumn)}${range.endRow + 1}`;
  return start === end ? start : `${start}:${end}`;
}
