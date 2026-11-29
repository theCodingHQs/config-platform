/**
 * Starter layouts for a new Excel (grid) export template. Each is built from the chosen entity's
 * own fields (see planStarter): a Summary report, a Register and a Daily checklist.
 */
import type { GridExportTemplateDefinition } from '../export-template-grid.js';
import { planStarter, type StarterEntityInput } from './starter-fields.js';
import { buildSummaryReport } from './summary-report.js';
import { buildRegisterReport } from './register-report.js';
import { buildDailyChecklist } from './daily-checklist.js';

export { planStarter, type StarterEntityInput, type StarterField, type StarterPlan } from './starter-fields.js';
export { buildSummaryReport } from './summary-report.js';
export { buildRegisterReport } from './register-report.js';
export { buildDailyChecklist } from './daily-checklist.js';

export type GridStarterTemplateId = 'summary' | 'register' | 'checklist';

export const GRID_STARTER_TEMPLATES: Array<{
  id: GridStarterTemplateId;
  name: string;
  description: string;
  /** 'interactive' starters are filled in within Excel (checkbox cells) rather than from your data */
  category: 'data' | 'interactive';
}> = [
  {
    id: 'summary',
    name: 'Summary report',
    description:
      'Key figures, a breakdown table with each group’s share and data bars, and charts by group and over time — for the From/To period chosen when downloading, or emailed on a schedule.',
    category: 'data',
  },
  {
    id: 'register',
    name: 'Register',
    description: 'Every record of the period in a clean list, newest first, with key figures, totals under the number columns and a data bar on the main number.',
    category: 'data',
  },
  {
    id: 'checklist',
    name: 'Daily checklist',
    description:
      'One row per record and a box for each day of the month. Tick in Excel on the days an item meets its target; counts, % and charts update as you tick.',
    category: 'interactive',
  },
];

export function buildGridStarterTemplate(entity: StarterEntityInput, kind: GridStarterTemplateId): GridExportTemplateDefinition {
  switch (kind) {
    case 'register':
      return buildRegisterReport(entity);
    case 'checklist':
      return buildDailyChecklist(entity);
    default:
      return buildSummaryReport(entity);
  }
}

/** One line on what a starter will use from this entity, shown before it's applied */
export function describeGridStarter(entity: StarterEntityInput, kind: GridStarterTemplateId): string {
  const plan = planStarter(entity);
  const period = `period by ${plan.date.label}`;
  if (kind === 'summary') {
    const groups = plan.category ? `groups by ${plan.category.label}` : `groups by month of ${plan.date.label}`;
    return `Uses: ${groups}${plan.amount ? `, totals ${plan.amount.label}` : ''}, ${period}.`;
  }
  if (kind === 'register') {
    const shown = plan.table.slice(0, 4).map((f) => f.label);
    const more = plan.table.length > 4 ? ` and ${plan.table.length - 4} more` : '';
    return `Lists: ${shown.join(', ')}${more}; newest ${plan.date.label} first, ${period}.`;
  }
  const item = plan.title ?? plan.category ?? plan.table[0];
  return `Rows: one per ${plan.entityLabel} record, named by ${item?.label ?? 'its id'}; boxes for days 1–31.`;
}
