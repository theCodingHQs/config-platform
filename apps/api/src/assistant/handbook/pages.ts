/**
 * The pages chapter: how a page draft behaves when the app runs it (apps/web/src/renderer), what
 * the server keeps, and the traps. Block props themselves are listed by api-reference.ts.
 */
import { FILTER_OPS_BY_FIELD_TYPE, FieldTypeSchema } from '@config-platform/schema';

const filterOps = () =>
  Object.entries(FILTER_OPS_BY_FIELD_TYPE)
    .filter(([type]) => (FieldTypeSchema.options as readonly string[]).includes(type))
    .map(([type, ops]) => `${type}: ${ops.join(' ')}`)
    .join('; ');

export const pagesChapter = () => `## How pages work
### The draft
- { schemaVersion: 2, id, version, route, state, dataSources, root, width?, icon?, allowedRoles? }. Other keys are dropped without notice (no name or title in the draft: the sidebar shows the page's name; a heading is a text block).
- The server sets id. On PUT, send the whole draft you read with its route unchanged (a missing route becomes "/", which breaks the page) and expectedVersion = the version from GET /pages/:id. The version rises with every PUT, publish, settings change and folder move: re-read, or use <<n.version>> after an earlier change in the same proposal.
- People see the published version: POST /pages/:id/publish after creating or changing. Publishing also makes allowedRoles live. Check brokenBindings in every reply; they don't stop publishing.
- Routes are exact text and unique in the workspace; never "/" (the app's start). There are no route parameters: /machines/:id matches only that literal text. Pass values in the query string (?machine=M12 → {{ params.machine }}, always text). A page in a folder has the route "/<folder-slug>/<page-slug>": POST /pages with folderId does not build it, so send that route yourself, or move the page with PUT /pages/:id/navigation (which rebuilds it).
- state holds starting values (literal: {{ }} inside state isn't worked out). Initialise record ids to "" (null fails in recordId).
- Ids: every block id unique in the page; data source ids identifier-like (ds_tasks), used as ds.ds_tasks.
- Block props are checked only when the page is shown: a wrong prop saves fine, then the block and everything inside it shows a red "Invalid props" box. The pre-check checks props against the block schemas; follow them exactly.

### Layout
- Containers: stack, grid, card, modal, tabs. Children of any other block are not shown.
- stack: direction vertical | horizontal, gap (16), align/justify, wrap, padding, background (transparent, surface, surface-subtle, surface-2), border, borderRadius. Horizontal stacks wrap on phones.
- grid: columns 1–12, gap, minColWidth (auto-fit). No column spans. One column on phones.
- card: title, subtitle, headerIcon, variant (default, bordered, flat, elevated, plain), padding (none, sm, md, lg) and a body layout like stack.
- tabs: tabs[i] goes with children[i] — one child per tab (wrap several blocks in a stack). Actions can't switch tabs.
- modal: shown while state[openStateKey] is true; its X and the overlay set it to false. Put modals directly under root.
- Every leaf block takes flex, width, minWidth, maxWidth, alignSelf (numbers are px; default full width).

### Blocks that matter
- text: value must be text — "Total: {{ … }}" or concat(); a lone {{ }} giving a number fails. Variants h1, h2, h3, body, caption, muted.
- button: label (text), variant primary | secondary | danger | ghost, icon, onClick actions.
- input / select: write state[valueKey]. select options are a fixed list [{ label, value }] (values are text); onChangeAction sees the old value, so bind filters to state instead.
- table: columns [{ fieldId }] with field ids only (no labels, widths or formats; cells format by field type). With source it pages by the data source's limit; onRowClick gets row (keys are field names: row.id). No built-in search: an input (valueKey "search") plus a filter { "title,code": { "contains": "{{ state.search }}" } }.
- form: mode create, or edit with recordId. Saves only the fields listed (not read-only, hidden or calculated ones); there are no default values — to create a record with a fixed parent, use inputs and a button with createRecord. onSuccess runs after the save with row = the saved record; onSubmit is the same; onDelete must itself contain deleteRecord; showHeader false inside modals. A form never closes its modal: do that in onSuccess.
- details: shows a record from its source's loaded rows (it never fetches); with recordId it picks that row. For a record page, give the data source filter { "id": "{{ params.id }}" } and leave recordId out.
- stat: entityId, op count | sum | avg | min | max, fieldId (number; min/max also dates), filter, label, prefix, suffix, icon, color. It ignores data sources.
- chart: type bar or line only; groupByFieldId (required) and aggregateFieldId are field ids; aggregateOp; one series, at most 50 groups; labels are raw values (reference fields show record ids). Filter it by binding it to a data source.
- visual: visualId, height (80–3000), title.
- exportButton: template (export template id), format (grid layouts: xlsx only), parameters { name: value } (unset ones are asked for), filters as an array [{ fieldId, op, value }]. Hidden from roles without export rights.

### Data sources
{ id, entityId, filter?, sort?: { fieldId, order } (one only), limit (default 10, at most 100) }.
filter: { field: value } or { field: { op: value } }; field by id or name, or "a,b" for any-of. A {{ }} value that comes out empty drops that condition. At most 10 conditions. Filters can read state and params only (not live or row). Errors are silent: a table just shows "No records found."
Operators by field type: ${filterOps()}. contains ignores case; in takes "a,b"; isNull takes true/false; dates are YYYY-MM-DD; a link field takes the linked record's id.

### Actions (run in order; a failure stops the chain and shows its message)
- navigate { pageId, with: { name: value } } (the target must be published) or { url: "/orders?status={{ state.s }}" } (inside the app only).
- setState { key, value } or { values: { … } } (keys are flat).
- openModal / closeModal { modalKey: the modal's openStateKey }.
- createRecord { entityId, data: { field: value }, resultStateKey? }; updateRecord { entityId, id, data }; deleteRecord { entityId, id } (no built-in confirm: put confirm first).
- refetch { source? }; showToast { message, variant info | success | warning | error }; confirm { title?, message, confirmLabel?, cancelLabel? } (cancel stops the chain quietly).
- exportCsv { source | entityId, filename }: only loaded rows / at most 100, raw values — prefer exportButton.
- if on any action skips it when false.

### Navigation and settings
Folders: POST /pages/navigation/folders { name, parentId?, icon? }; names unique per level; only empty folders can be deleted. Pages are appended (no reordering). PUT /pages/:id/settings { name, slug, folderId, width "theme" | "full", icon, hidden } applies at once without publishing; hidden: true keeps the page reachable but out of the sidebar. Icons must be valid names (find_icons).
allowedRoles limits which editors and viewers see the page (["editor"] hides it from viewers); builders and above always see every page. It doesn't protect data (permissions do).

### Starters (prefer them, then adjust)
- CRUD list: heading + "New" button opening a create form in a modal; a table of the first 4 fields (or your columns) sorted by the first date; clicking a row opens an edit form in a second modal with delete (confirm → delete → close → refetch → toast). State editRecordId, createModalOpen, editModalOpen.
- Master/Detail: a table and a details panel side by side; clicking a row sets selectedId.
- Dashboard: count/average/max stats, then tabs with a chart and a table.
Starter block ids are fixed (root_stack, table_node…): rename them when combining two starters in one page. title, columns and sort apply to the CRUD list only.

### Field ids or names?
Ids (c_…, use <<field:entity.field>> in proposals): table columns, form fields, details fields, chart fields, stat fieldId, exportButton filters. Names: row.x, ds.<id>[i].x, record bodies. Either: data source filter and sort keys, createRecord/updateRecord data.`;
