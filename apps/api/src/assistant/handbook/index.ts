/**
 * The assistant's handbook: how each part of the app really works, so it builds right the first
 * time instead of guessing. One chapter per area, read with api_reference before building there
 * (and by read_manual for questions). Lists inside come from the code; the words and the lessons
 * are written down here — when the app changes how something behaves, change its chapter too.
 */
import type { ApiArea } from '../api-catalog.js';
import { membersChapter, permissionsChapter } from './access.js';
import { entitiesChapter, recordsChapter } from './data.js';
import { expressionsChapter } from './expressions.js';
import { exportsChapter, reportsChapter } from './exports.js';
import { liveChapter } from './live.js';
import { pagesChapter } from './pages.js';
import { visualsChapter } from './visuals.js';
import { libraryChapter, workspaceChapter } from './workspace.js';

const join = (...chapters: Array<() => string>) => () => chapters.map((c) => c()).join('\n\n');

export const HANDBOOK: Record<ApiArea, () => string> = {
  entities: join(entitiesChapter, expressionsChapter),
  records: recordsChapter,
  pages: join(pagesChapter, expressionsChapter),
  'export-templates': exportsChapter,
  'report-schedules': reportsChapter,
  visuals: join(visualsChapter, expressionsChapter),
  live: join(liveChapter, expressionsChapter),
  permissions: permissionsChapter,
  members: membersChapter,
  workspace: workspaceChapter,
  library: libraryChapter,
};

/** The handbook chapters for one area */
export function handbookFor(area: ApiArea): string {
  return HANDBOOK[area]();
}
