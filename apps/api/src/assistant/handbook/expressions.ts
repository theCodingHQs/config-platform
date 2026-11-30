/**
 * The expression language pages, visuals, live tag rules, live rules and calculated fields share
 * (packages/schema expression.ts), with what each place adds. Function lists come from the code;
 * the words for each function are here, and a test checks every function has them.
 */
import { FORMULA_FUNCTIONS, PURE_FUNCTIONS, VISUAL_FUNCTION_DOCS } from '@config-platform/schema';

/** What each expression function does */
export const FUNCTION_WORDS: Record<string, string> = {
  concat: 'concat(a, b, …) joins as text (null → "")',
  upper: 'upper(text)',
  lower: 'lower(text)',
  trim: 'trim(text)',
  round: 'round(n, decimals = 0)',
  floor: 'floor(n)',
  ceil: 'ceil(n)',
  abs: 'abs(n)',
  min: 'min(a, b, …) — blanks count as 0 and lists are not flattened',
  max: 'max(a, b, …) — blanks count as 0 and lists are not flattened',
  sum: 'sum(…) adds numbers, flattening lists and skipping blanks',
  avg: 'avg(…) averages numbers, flattening lists and skipping blanks (nothing → 0)',
  formatDate: 'formatDate(v) a date as text in the browser or server locale (not the workspace date settings)',
  formatNumber: 'formatNumber(n, decimals = 2) fixed decimals, as text',
  coalesce: 'coalesce(a, b, …) the first value that is not blank',
  default: 'default(v, fallback) v, or fallback when v is blank',
  countTrue: 'countTrue(…) how many values are true / "true" / non-zero (lists flattened)',
  count: 'count(…) how many values are filled in (lists flattened)',
  if: 'if(condition, whenTrue, whenFalse) (both sides are worked out)',
  isBlank: 'isBlank(v) true for null, undefined or ""',
};

const words = (names: readonly string[]) => names.map((n) => `- ${FUNCTION_WORDS[n] ?? n}`).join('\n');

/** Every function name an expression or formula can use (for the test that each has words) */
export const ALL_FUNCTION_NAMES = [...Object.keys(PURE_FUNCTIONS), ...Object.keys(FORMULA_FUNCTIONS)];

export const expressionsChapter = () => `## Expressions (shared by pages, visuals, live and formulas)
Syntax: numbers, "text" or 'text', true/false/null, a.b and a["b"], [lists], function calls, the ternary c ? a : b.
Operators: + - * / % == != === !== < <= > >= && || ?? ! and unary -. "==" is loose ("1" == 1); text comparison is case-sensitive; + joins text when either side is text; x / 0 gives 0.
Not allowed: object literals {…}, method calls (x.toFixed()), | & ^ << >> ** ~, the words constructor/prototype/__proto__ anywhere.
Limits: 500 characters and a nesting depth of 10. A long chain such as a + b + c + … (about 9 or more operators) or many nested ternaries goes over it and gives nothing; use sum(…), pick(…) or split the work.
An unknown name or missing member is undefined (no error); a failed expression gives nothing.

Functions everywhere:
${words(Object.keys(PURE_FUNCTIONS))}
There is no if() outside calculated fields: use c ? a : b. There are no date functions (no today, now, year, date difference).

Calculated fields also have:
${words(Object.keys(FORMULA_FUNCTIONS))}
- range("first_field", "last_field") the fields from first to last in field order, only inside sum, avg, count or countTrue

Visuals also have:
${VISUAL_FUNCTION_DOCS.map((d) => `- ${d.signature}: ${d.detail}`).join('\n')}

What each place can read:
- Pages: {{ … }} in props (a prop that is only {{ expr }} keeps the value's type; mixed text becomes text). state.<key>, params.<name> (the page address's query string, always text), ds.<dataSourceId> (the loaded rows; keys are field names plus id, created_at, updated_at), live.<tag>, liveInfo. user.id, user.email, user.name (the email; accounts have no separate name) and user.role (owner, admin, builder, editor or viewer) are the signed-in person — good for showing or hiding buttons, never as protection (permissions protect data). In actions also row (the clicked or saved record) and error. visibleIf is an expression with or without braces.
- Visuals: bare expressions, never {{ }} (braces fail). live.<tag>, liveInfo, and inside a symbol inputs.<name>.
- Live tag rules: message (the received message), topic.
- Live rules: value, previous, tag, ts, now, live.<tag>.
- Calculated fields: the record's field names, and link.field to look one level through a link field.
- Live tags are found by reading the text for live.<name>: write them out literally (live.line1.speed); live["x"] or a name built at run time never gets data. When a tag is also a group (line1 and line1.speed both exist), live.line1 is a group and its own value is live.line1._value.`;
