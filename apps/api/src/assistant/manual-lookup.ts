/**
 * Finds the manual topics a "how do I…" question is about, so the server can hand them to the
 * brain with the question. A small model often answers from its own imagination instead of
 * looking the topic up; given the right page, it answers from the page.
 */
import { MANUAL_TOPICS, type ManualTopic } from './app-manual.js';

/** Most specific topics first: when two topics match equally, the earlier one wins */
const KEYWORDS: Array<[ManualTopic, RegExp]> = [
  ['calculated-fields', /\b(calculated|formulas?|calculate|lookups?|countTrue|expression)\b/i],
  ['report-schedules', /\b(schedules?|scheduled|email(ed|s)?|every (day|week|monday|month)|recipients?)\b/i],
  ['visuals', /\b(visuals?|drawings?|symbols?|animat\w*|shapes?|blink|pulse|spin|flow|glide)\b/i],
  ['live', /\b(live|tags?|connections?|machines?|mqtt|opc ?ua|modbus|websocket|http push|simulator|edge agent|sensors?)\b/i],
  ['permissions', /\b(permissions?|roles?|access|hidden|read[- ]only|viewer|editor|builder|who can)\b/i],
  ['export-templates', /\b(export|templates?|reports?|excel|xlsx|pdf|csv|grid designer|datasets?|highlight|colou?r scales?|data bars?|file name)\b/i],
  ['pages', /\b(pages?|screens?|buttons?|forms?|blocks?|navigation|publish|draft|page builder|charts?|stats?)\b/i],
  ['entities', /\b(entit(y|ies)|fields?|tables?|columns?|select|options?|link(ed)? field|reference|import|duplicates?|unique|required)\b/i],
  ['overview', /\b(studio|what can (it|this|the app)|get started|overview)\b/i],
];

/** "How do I…", "What is…", "Where can I…" (not "how many" / "how much", which are data questions) */
const HOW_TO = /\b(how (do|can|to|does|should)|what (is|are|does)|where (is|are|do|can)|can i|is it possible|explain|help me|steps?)\b/i;

/** The topics a how-to question is about, best match first (none for data questions) */
export function topicsFor(question: string, max = 2): ManualTopic[] {
  if (!HOW_TO.test(question) || /\bhow (many|much)\b/i.test(question)) return [];
  const scored = KEYWORDS.map(([topic, pattern]) => [topic, (question.match(new RegExp(pattern.source, 'gi')) ?? []).length] as const)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1]);
  return scored.slice(0, max).map(([topic]) => topic);
}

/** The manual pages for a question, ready to give the brain, or '' when none apply */
export function manualFor(question: string): string {
  const topics = topicsFor(question);
  if (!topics.length) return '';
  return `From the app's manual (answer how-to questions from this; don't add menu names, functions or links it doesn't mention):\n\n${topics
    .map((t) => `[${t}]\n${MANUAL_TOPICS[t]()}`)
    .join('\n\n')}`;
}
