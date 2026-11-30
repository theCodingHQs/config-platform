/**
 * The workspace and library chapters: theme, dates, usage and audit, and the ready-made solutions
 * and shared library — how they really behave and the traps. Lists come from the code.
 */
import {
  DATE_DISPLAY_FORMATS,
  SHARED_KINDS,
  SOLUTION_TEMPLATES,
  ThemeDensityOverrideSchema,
  ThemePresetIdSchema,
  ThemeRadiusOverrideSchema,
  TIME_DISPLAY_FORMATS,
  WEEK_START_OPTIONS,
} from '@config-platform/schema';

const list = (items: readonly unknown[]) => items.map((i) => (typeof i === 'object' && i && 'value' in i ? String((i as { value: unknown }).value) : String(i))).join(', ');

export const workspaceChapter = () => `## How workspace settings work
### Theme (PATCH /workspace/theme)
- { presetId, overrides }: presetId ${list(ThemePresetIdSchema.options)} (each has light and dark colours); overrides: accent (#rrggbb), radius ${list(ThemeRadiusOverrideSchema.options)}, density ${list(ThemeDensityOverrideSchema.options)}, textSize 12–18 (steps of 0.5), layout { contentWidth 640–2560 or "full", contentAlign center | start, pagePadding 0–64, sidebarWidth 180–360 }. No other colours or fonts.
- PATCH replaces the whole theme: read GET /workspace/theme, take its themeConfig, change what was asked and send all of it back (leaving out presetId gives neutral; leaving out overrides clears them). Sending the whole GET reply is refused.
- An accent with poor contrast is saved with a warning: mention it. The theme changes the app, not visual drawings (their --vis- colours only follow light/dark). Light or dark mode is each person's own choice, not a workspace setting.

### Dates (PUT /workspace/date-settings)
- dateFormat ${list(DATE_DISPLAY_FORMATS)}; timeFormat ${list(TIME_DISPLAY_FORMATS)}; weekStart ${list(WEEK_START_OPTIONS)}; timeZone (an IANA name such as Europe/Berlin). Needs admin.
- PUT replaces everything: send all four (leaving out timeZone resets it to UTC).
- The workspace time zone decides "today", day boundaries in exports and report email times; how times are shown follows each person's own settings.

### Other
GET /workspace/usage (records, pages… against the plan's limits) for any member; GET /audit-logs (admin): limit, offset, action (e.g. live.connection.create, member.invite), entityType. Email settings are made by people in Settings.`;

export const libraryChapter = () => `## How ready-made solutions and the shared library work
### Solutions (POST /solution-templates/:id/install)
Available: ${SOLUTION_TEMPLATES.map((s) => s.id).join(', ')}. Body { sampleData: false } to install without sample data (default true; production-tracker always adds some).
Its entities must not exist yet (409), except a shared "machine" entity, which is reused with missing fields added. Pages come published in the solution's folder; reports come as unpublished drafts (publish them). A partial install answers with warnings: read them.

### Shared library (/shared)
Frozen releases of this workspace's own items (kinds: ${list(SHARED_KINDS)}). GET /shared without ?kind= lists only symbols: ask with ?kind=page-template, export-template or solution.
- Shared symbols are placed in drawings with ref "shared:<itemId>" (always the latest release).
- POST /shared/:id/use creates nothing: it answers { definition, missingFields, entityMap } with fields matched by name, then label. Put <<1.definition>> into a page or export template change that follows in the same proposal.
- Installing a shared solution: first GET /shared/:id/install-plan; every entity whose name exists needs choices[solutionEntityId] = { action: "reuse", entityId, addFields: [] } or { action: "create", label }, otherwise it is refused. No records are copied; clashing routes get "-2".`;
