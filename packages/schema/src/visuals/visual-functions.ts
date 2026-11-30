/**
 * Extra functions for visual bindings and rules, on top of the usual expression functions:
 *   scale(live.cart.position, 0, 30700, 20, 1380)   a value in one range → the same place in another
 *   clamp(live.tank.level, 0, 100)
 *   pick(live.machine1.status, "running", "green", "alarm", "red", "grey")   value → result, last = otherwise
 * Shared so the Studio assistant's handbook lists exactly what drawings can use.
 */
import type { ExpressionFunctions } from '../expression.js';

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const VISUAL_FUNCTIONS: ExpressionFunctions = {
  scale: (value: unknown, inMin: unknown, inMax: unknown, outMin: unknown, outMax: unknown) => {
    const [v, a, b, c, d] = [value, inMin, inMax, outMin, outMax].map(num);
    if (a === b) return c;
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return c + t * (d - c);
  },
  clamp: (value: unknown, min: unknown, max: unknown) => Math.min(num(max), Math.max(num(min), num(value))),
  pick: (value: unknown, ...pairs: unknown[]) => {
    for (let i = 0; i + 1 < pairs.length; i += 2) if (String(pairs[i]).toLowerCase() === String(value).toLowerCase()) return pairs[i + 1];
    return pairs.length % 2 === 1 ? pairs[pairs.length - 1] : null;
  },
};

/** The functions above, described for suggestions while typing and for the assistant */
export const VISUAL_FUNCTION_DOCS = [
  { name: 'scale', signature: 'scale(value, from, to, newFrom, newTo)', detail: 'A value in one range → the same place in another (kept inside the new range)' },
  { name: 'clamp', signature: 'clamp(value, min, max)', detail: 'Kept between min and max' },
  { name: 'pick', signature: 'pick(value, match, result, …, otherwise)', detail: 'The result for whichever match the value is (ignoring case); the last argument is used when none match' },
] as const;
