/**
 * The screen the person has open, in words the assistant understands, so "this template" or
 * "this page" means the one being edited. Ids are passed on: the actions accept an id where they
 * take a name.
 */
const SCREENS: Array<[RegExp, (id: string) => string]> = [
  [/^\/studio\/export-templates\/([^/]+)\/designer/, (id) => `the export template designer, editing the export template with id ${id} (pass that id as "template" to look at it)`],
  [/^\/studio\/pages\/([^/]+)/, (id) => `the page builder, editing the page with id ${id} (pass that id as "page" to look at it)`],
  [/^\/studio\/visuals\/([^/]+)/, (id) => `the Visuals editor, editing the drawing with id ${id}`],
  [/^\/studio\/data/, () => 'Studio > Data Entities'],
  [/^\/studio\/pages/, () => 'Studio > Pages'],
  [/^\/studio\/export-templates/, () => 'Studio > Export Templates'],
  [/^\/studio\/report-schedules/, () => 'Studio > Export Templates > Report emails'],
  [/^\/studio\/live/, () => 'Studio > Live'],
  [/^\/studio\/visuals/, () => 'Studio > Visuals'],
  [/^\/studio\/permissions/, () => 'Studio > Permissions'],
  [/^\/studio\/theme/, () => 'Studio > Theme'],
  [/^\/studio\/settings/, () => 'Studio > Settings'],
  [/^\/studio\/platform/, () => 'Studio > Platform setup'],
];

export function describeScreen(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const clean = path.split(/[?#]/)[0];
  for (const [pattern, describe] of SCREENS) {
    const match = clean.match(pattern);
    if (match) return describe(decodeURIComponent(match[1] ?? ''));
  }
  return clean === '/' ? 'the app (not Studio)' : `the app page at ${clean}`;
}
