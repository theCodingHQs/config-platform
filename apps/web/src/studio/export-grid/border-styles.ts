/**
 * Border line styles between a grid template ("thin", "thick", "double"…) and Univer, which keeps
 * them as numbers (its BorderStyleTypes). Without this, every border showed and saved as thin.
 */
import type { GridCellStyle } from "@config-platform/schema";

type GridBorderStyle = NonNullable<NonNullable<NonNullable<GridCellStyle["border"]>["top"]>["style"]>;

/** Univer's BorderStyleTypes values */
const UNIVER = { NONE: 0, THIN: 1, HAIR: 2, DOTTED: 3, DASHED: 4, DASH_DOT: 5, DASH_DOT_DOT: 6, DOUBLE: 7, MEDIUM: 8, MEDIUM_DASHED: 9, MEDIUM_DASH_DOT: 10, MEDIUM_DASH_DOT_DOT: 11, SLANT_DASH_DOT: 12, THICK: 13 } as const;

const TO_UNIVER: Record<GridBorderStyle, number> = {
  thin: UNIVER.THIN,
  hair: UNIVER.HAIR,
  dotted: UNIVER.DOTTED,
  dashed: UNIVER.DASHED,
  double: UNIVER.DOUBLE,
  medium: UNIVER.MEDIUM,
  thick: UNIVER.THICK,
};

/** Univer's styles the template can't hold become the closest one it can */
const FROM_UNIVER: Record<number, GridBorderStyle> = {
  [UNIVER.THIN]: "thin",
  [UNIVER.HAIR]: "hair",
  [UNIVER.DOTTED]: "dotted",
  [UNIVER.DASHED]: "dashed",
  [UNIVER.DASH_DOT]: "dashed",
  [UNIVER.DASH_DOT_DOT]: "dashed",
  [UNIVER.SLANT_DASH_DOT]: "dashed",
  [UNIVER.DOUBLE]: "double",
  [UNIVER.MEDIUM]: "medium",
  [UNIVER.MEDIUM_DASHED]: "dashed",
  [UNIVER.MEDIUM_DASH_DOT]: "dashed",
  [UNIVER.MEDIUM_DASH_DOT_DOT]: "dashed",
  [UNIVER.THICK]: "thick",
};

export const gridToUniverBorderStyle = (style: GridBorderStyle | undefined): number => TO_UNIVER[style ?? "thin"] ?? UNIVER.THIN;

/**
 * A Univer border side's style for the template; null when it has none. `legacy` is the style name
 * older designer versions kept beside a number that was always 1.
 */
export function univerToGridBorderStyle(s: number | undefined, legacy?: string): GridBorderStyle | null {
  if (s === UNIVER.NONE) return null;
  if ((s === undefined || s === UNIVER.THIN) && legacy && legacy in TO_UNIVER) return legacy as GridBorderStyle;
  return FROM_UNIVER[s ?? UNIVER.THIN] ?? "thin";
}
