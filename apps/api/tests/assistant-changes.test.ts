import { describe, it, expect } from 'vitest';
import { VisualNodeSchema, type AssistantEvent, type AssistantProposalStatus, type ErdTable } from '@config-platform/schema';
import { findRoute, isDanger } from '../src/assistant/api-catalog.js';
import { checkChanges } from '../src/assistant/change-tools.js';
import { isDeferred, resolveValue, type ResolveContext } from '../src/assistant/change-placeholders.js';
import { applyChanges, type ApiCall } from '../src/assistant/apply-changes.js';
import { proposer, replyGist } from '../src/assistant/proposal-flow.js';
import type { ProposalStore } from '../src/assistant/proposals.js';
import { referenceFor } from '../src/assistant/api-reference.js';

const column = (id: string, name: string, type: any, extra: Record<string, unknown> = {}) => ({
  id, name, label: name[0].toUpperCase() + name.slice(1), physicalColumnName: id, type, required: false, unique: false, isPrimary: id === 'id', position: 0, isForeignKey: false, config: {}, ...extra,
});
const MACHINES: ErdTable = {
  id: 't_mach',
  name: 'machines',
  label: 'Machines',
  physicalTableName: 'machines',
  version: 4,
  columns: [column('id', 'id', 'text'), column('c_name', 'name', 'text'), column('c_line', 'line', 'select'), column('c_hours', 'hours', 'number'), column('c_since', 'since', 'date')],
};
const context = (replies: unknown[] = [], entities: ErdTable[] = [MACHINES]): ResolveContext => ({ replies, entities: async () => entities });

describe('what the assistant may reach', () => {
  it('allows the Studio API and nothing that signs in, configures the server or wipes the workspace', () => {
    expect(findRoute('POST', '/schema/entities')?.does).toBe('Create an entity');
    expect(findRoute('PUT', '/pages/p_1')?.does).toBe("Change a page's draft");
    // A fixed path wins over one with an id in it
    expect(findRoute('GET', '/pages/navigation')?.does).toMatch(/navigation/);
    expect(findRoute('GET', '/pages/p_1?x=1')?.does).toMatch(/Read a page/);
    for (const [method, path] of [
      ['PUT', '/platform/settings'],
      ['POST', '/auth/login'],
      ['POST', '/assistant/chat'],
      ['DELETE', '/workspace/tenant'],
      ['POST', '/workspace/import'],
      ['GET', '/workspace/export'],
      ['POST', '/live/connections/c1/push-token'],
      ['POST', '/live/agents/a1/token'],
      ['PUT', '/workspace/email-settings'],
      ['POST', '/shared'],
      ['GET', '/pages/../platform/settings'],
    ]) {
      expect(findRoute(method, path), `${method} ${path}`).toBeNull();
    }
    expect(isDanger(findRoute('DELETE', '/pages/p_1')!)).toBe(true);
    expect(isDanger(findRoute('PATCH', '/members/u1/role')!)).toBe(true);
    expect(isDanger(findRoute('POST', '/pages')!)).toBe(false);
  });

  it('describes each area from the real schemas, with the icon list and shared drafts kept out of the way', () => {
    const pages = referenceFor('pages');
    expect(pages).toMatch(/POST \/pages — Create a page/);
    expect(pages).toMatch(/"\$starter": "page"/);
    expect(pages).toMatch(/- table: \{/);
    // The page draft is described once and referred to by both bodies
    expect(pages.match(/PageDraft: \{/g)).toHaveLength(1);
    expect(pages).toContain('#/definitions/PageDraft');
    expect(pages).toMatch(/An icon name \(look them up with find_icons\)/);
    // Room to spare under what api_reference passes back (60,000 characters)
    expect(pages.length).toBeLessThan(45_000);
    expect(referenceFor('export-templates')).toMatch(/"\$starter": "excel", "kind": "summary" \| "register" \| "checklist"/);
    // Repeated bodies are named, not repeated
    expect(referenceFor('live')).toMatch(/PUT \/live\/rules\/:id — Change a live rule\n {2}Body: same as POST \/live\/rules/);
  });
});

describe('checking proposed changes before the person sees them', () => {
  it('passes good changes, and explains what to fix in the rest', () => {
    expect(checkChanges([{ method: 'POST', path: '/pages/navigation/folders', body: { name: 'Plant' }, summary: 'Folder' }])).toEqual([]);
    expect(checkChanges([])).toEqual(['Give at least one change.']);
    expect(checkChanges([{ method: 'POST', path: '/platform/admins', body: {}, summary: 'x' }])[0]).toMatch(/isn't available to the assistant/);
    expect(checkChanges([{ method: 'GET', path: '/pages', summary: 'x' }])[0]).toMatch(/needs a method/);
    // The same schema the server uses finds the mistake
    const bad = checkChanges([{ method: 'POST', path: '/schema/entities', body: { name: 'bad name', label: 'Bad', fields: [] }, summary: 'x' }]);
    expect(bad[0]).toMatch(/^Change 1 \(Create an entity\): name: Name must be alphanumeric$/);
    // Only earlier changes can be used
    expect(checkChanges([{ method: 'POST', path: '/pages/<<1.id>>/publish', summary: 'x' }])[0]).toMatch(/only earlier changes/);
    expect(checkChanges([{ method: 'POST', path: '/pages/navigation/folders', body: { name: 'A' } }])[0]).toMatch(/give a summary/);
  });

  it('asks for the version a visual was read at before the person sees the change', () => {
    const visual = { name: 'Line 1 overview', kind: 'drawing', definition: { version: 2, nodes: [] } };
    expect(checkChanges([{ method: 'PUT', path: '/visuals/vis_1', body: visual, summary: 'Restyle' }])).toEqual([
      'Change 1 (Change a visual or symbol): expectedVersion: Required: the version you read with GET /visuals/:id',
    ]);
    expect(checkChanges([{ method: 'PUT', path: '/visuals/vis_1', body: { ...visual, expectedVersion: 5 }, summary: 'Restyle' }])).toEqual([]);
    // The reference says so, and describes the drawing once for both bodies
    const reference = referenceFor('visuals');
    expect(reference).toMatch(/expectedVersion = the version you read/);
    expect(reference.match(/VisualDrawing: \{/g)).toHaveLength(1);
    // …and how to keep a big drawing small enough to write in one reply, with an example that is a real shape
    expect(reference).toMatch(/make a symbol in the same proposal .* place copies with ref "<<1\.id>>"/);
    expect(reference).toMatch(/runs of tick marks or grid lines as one path/);
    const example = JSON.parse(reference.match(/\{ "id": "g1".*?\} \}/)![0]);
    expect(VisualNodeSchema.parse(example)).toMatchObject({ kind: 'symbol', ref: 'builtin:gauge', bindings: { value: 'live.line1.speed' } });
    // …and the attributes each shape has, from the editor's own lists
    expect(reference).toMatch(/- ellipse: rx, ry; centred on x, y \(there is no cx or cy\)/);
    expect(reference).toMatch(/pivot \(center\|anchor\|top-left/);
  });

  it('sends a drawing back when its shapes use attributes they do not have (they would be ignored)', () => {
    const gauge = {
      name: 'Gauge',
      kind: 'symbol',
      definition: {
        nodes: [
          { id: 'tile', kind: 'rect', attrs: { x: 0, y: 0, width: 150, height: 180, fill: '#333' } },
          ...['outer', 'scale', 'face', 'hub', 'lamp'].map((id) => ({ id, kind: 'ellipse', attrs: { cx: 75, cy: 78, rx: 30, ry: 30 } })),
          { id: 'needle', kind: 'line', attrs: { x1: 75, y1: 78, x2: 75, y2: 54 }, bindings: { transform: 'concat("rotate(", inputs.value, ")")' } },
          { id: 'g', kind: 'group', attrs: { x: 4 }, children: [{ id: 'word', kind: 'text', attrs: { text: 'OK' }, rules: [{ when: 'inputs.stop', set: { color: 'red' } }] }] },
          { id: 'press', kind: 'preset', ref: 'machine', attrs: { status: 'running' } },
          { id: 'copy', kind: 'symbol', ref: 'vis_x', attrs: { label: 'Speed' } },
        ],
      },
    };
    const problems = checkChanges([{ method: 'POST', path: '/visuals', body: gauge, summary: 'Gauge' }]);
    expect(problems).toEqual([
      'Change 1 (Create a visual or symbol): an ellipse has no "cx" (the position is x, y; an ellipse is centred on it), used on "outer", "scale", "face" and 2 more. See "Shape attributes" in api_reference visuals.',
      'Change 1 (Create a visual or symbol): an ellipse has no "cy" (the position is x, y; an ellipse is centred on it), used on "outer", "scale", "face" and 2 more. See "Shape attributes" in api_reference visuals.',
      expect.stringMatching(/a line has no "transform" \(use rotate \(degrees\).*pivot "anchor" turns around x, y\), used on "needle"/),
      expect.stringMatching(/a text has no "color", used on "word"/),
    ]);
    // Also when the drawing waits for an earlier change (a symbol made in the same proposal)
    const drawing = { name: 'Panel', definition: { nodes: [{ id: 'g1', kind: 'symbol', ref: '<<1.id>>', attrs: { x: 1 } }, { id: 'dot', kind: 'ellipse', attrs: { cx: 1, rx: 2, ry: 2 } }] } };
    expect(checkChanges([{ method: 'POST', path: '/visuals', body: gauge, summary: 'Gauge' }, { method: 'POST', path: '/visuals', body: drawing, summary: 'Panel' }]).filter((p) => p.startsWith('Change 2'))).toEqual([
      expect.stringMatching(/^Change 2 \(Create a visual or symbol\): an ellipse has no "cx".*"dot"/),
    ]);
  });

  it('leaves bodies that need earlier results to the server', () => {
    const changes = [
      { method: 'POST', path: '/schema/entities', body: { name: 'machines', label: 'Machines', fields: [] }, summary: 'Entity' },
      { method: 'POST', path: '/pages', body: { name: 'Machines', route: '/machines', draft: { $starter: 'page', entity: 'machines' } }, summary: 'Page' },
      { method: 'POST', path: '/schema/entities/<<1.entityId>>/fields', body: { expectedVersion: '<<1.version>>', name: 'x', label: 'X', type: 'text' }, summary: 'Field' },
    ];
    expect(checkChanges(changes)).toEqual([]);
    expect(isDeferred({ a: '{{ row.id }}' })).toBe(false);
    expect(isDeferred({ a: '<<entity:machines>>' })).toBe(true);
  });
});

describe('filling in what earlier changes made', () => {
  it('looks up replies, entities, fields and versions, and leaves page expressions alone', async () => {
    const ctx = context([{ entityId: 't_new', version: 1, nested: { list: [{ id: 'x9' }] } }]);
    expect(await resolveValue('<<1.entityId>>', ctx)).toBe('t_new');
    expect(await resolveValue('<<1.nested.list.0.id>>', ctx)).toBe('x9');
    // A value that is only a placeholder keeps its type
    expect(await resolveValue({ expectedVersion: '<<version:machines>>' }, ctx)).toEqual({ expectedVersion: 4 });
    expect(await resolveValue('/schema/entities/<<entity:Machines>>/fields/<<field:machines.hours>>', ctx, true)).toBe('/schema/entities/t_mach/fields/c_hours');
    expect(await resolveValue({ value: '{{ state.editRecordId }}', label: 'Line <<field:machines.line>>' }, ctx)).toEqual({ value: '{{ state.editRecordId }}', label: 'Line c_line' });
    await expect(resolveValue('<<2.id>>', ctx)).rejects.toThrow(/hasn't run yet/);
    await expect(resolveValue('<<field:machines.nope>>', ctx)).rejects.toThrow(/machines has no field "nope"/);
    await expect(resolveValue('<<entity:robots>>', ctx)).rejects.toThrow(/no entity "robots"/);
  });

  it('builds a whole page or Excel layout from a starter', async () => {
    const page: any = await resolveValue(
      { $starter: 'page', template: 'crud list', entity: 'machines', route: 'machines', columns: ['name', 'hours'], sort: { field: 'since', order: 'asc' } },
      context()
    );
    expect(page.route).toBe('/machines');
    expect(page.dataSources[0]).toMatchObject({ entityId: 't_mach', sort: { fieldId: 'c_since', order: 'asc' } });
    expect(JSON.stringify(page)).toContain('"columns":[{"fieldId":"c_name"},{"fieldId":"c_hours"}]');
    const excel: any = await resolveValue({ $starter: 'excel', kind: 'register', entity: 'machines' }, context());
    expect(excel.kind).toBe('grid');
    await expect(resolveValue({ $starter: 'excel', kind: 'poster', entity: 'machines' }, context())).rejects.toThrow(/no Excel starter "poster"/);
  });
});

describe('applying changes', () => {
  it('runs them in order with earlier results filled in, and stops at the first failure', async () => {
    const calls: Array<[string, string, unknown]> = [];
    let entityReads = 0;
    const call: ApiCall = async (method, path, body) => {
      calls.push([method, path, body]);
      if (method === 'GET') {
        entityReads++;
        return { status: 200, body: [MACHINES] };
      }
      if (path === '/pages/navigation/folders') return { status: 201, body: { id: 'f_1', name: 'Plant' } };
      if (path === '/pages') return { status: 201, body: { id: 'p_1' } };
      return { status: 422, body: { message: 'Invalid page definition' } };
    };
    const outcomes = await applyChanges(
      [
        { method: 'POST', path: '/pages/navigation/folders', body: { name: 'Plant' }, summary: 'Folder' },
        { method: 'POST', path: '/pages', body: { name: 'Machines', route: '/m', folderId: '<<1.id>>', draft: { $starter: 'page', entity: 'machines' } }, summary: 'Page' },
        { method: 'PUT', path: '/pages/<<2.id>>', body: { draft: {} }, summary: 'Change' },
        { method: 'POST', path: '/pages/<<2.id>>/publish', summary: 'Publish' },
      ],
      call
    );
    expect(outcomes.map((o) => [o.action, o.ok, o.message])).toEqual([
      ['Create a navigation folder', true, undefined],
      ['Create a page', true, undefined],
      ["Change a page's draft", false, 'Invalid page definition'],
      ['Publish a page (people see the draft from now on)', false, 'not run, because an earlier change failed'],
    ]);
    const pageBody = calls.find(([m, p]) => m === 'POST' && p === '/pages')![2] as any;
    expect(pageBody.folderId).toBe('f_1');
    expect(pageBody.draft.dataSources[0].entityId).toBe('t_mach');
    expect(calls.find(([m]) => m === 'PUT')![1]).toBe('/pages/p_1');
    expect(calls.some(([, p]) => p.endsWith('/publish'))).toBe(false);
    expect(entityReads).toBe(1);
  });

  it('refuses a path that only becomes off-limits once filled in', async () => {
    const call: ApiCall = async () => ({ status: 201, body: { id: '../../platform/settings' } });
    const outcomes = await applyChanges(
      [
        { method: 'POST', path: '/pages/navigation/folders', body: { name: 'x' }, summary: 'x' },
        { method: 'DELETE', path: '/pages/<<1.id>>', summary: 'x' },
      ],
      call
    );
    expect(outcomes[1].ok).toBe(false);
    expect(outcomes[1].message).toMatch(/isn't something the assistant may do/);
  });

  it('keeps the ids of what was made when shortening a reply', () => {
    const gist = replyGist({ ddl: 'CREATE TABLE …'.repeat(500), success: true, migrationId: 'm1', entityId: 't_9', version: 1 });
    expect(gist.startsWith('{"entityId":"t_9","version":1,"success":true')).toBe(true);
    expect(gist).not.toContain('CREATE TABLE');
  });
});

describe('a proposal from start to end', () => {
  function memoryStore(answer: AssistantProposalStatus | null) {
    const rows = new Map<string, { status: AssistantProposalStatus; results?: unknown }>();
    const store: ProposalStore = {
      async create(p) {
        rows.set(p.id, { status: 'pending' });
        if (answer) setTimeout(() => rows.set(p.id, { status: answer }), 5);
      },
      async status(id) {
        return rows.get(id)?.status ?? null;
      },
      async decide() {
        return 'ok';
      },
      async expire(id) {
        const row = rows.get(id)!;
        if (row.status === 'pending' || row.status === 'approved') row.status = 'expired';
        return row.status;
      },
      async finish(id, status, results) {
        rows.set(id, { status, results });
      },
    };
    return { store, rows };
  }
  const change = [{ method: 'POST' as const, path: '/pages/navigation/folders', body: { name: 'Plant' }, summary: 'A folder for the plant pages' }];

  it('applies the changes once the person says so, and tells everyone what happened', async () => {
    const { store, rows } = memoryStore('approved');
    const events: AssistantEvent[] = [];
    const calls: string[] = [];
    const propose = proposer({
      store, tenantId: 't', userId: 'u', emit: (e) => events.push(e), signal: new AbortController().signal, pollMs: 2,
      call: async (method, path) => (calls.push(`${method} ${path}`), { status: 201, body: { id: 'f_1' } }),
    });
    const result = await propose('Plant folder', change);
    expect(calls).toEqual(['POST /pages/navigation/folders']);
    expect(result).toMatch(/^The person applied the changes; all of them worked\.\n1\. Create a navigation folder: done\. Reply: \{"id":"f_1"\}$/);
    expect(events[0]).toMatchObject({
      type: 'proposal',
      proposal: { title: 'Plant folder', changes: [{ action: 'Create a navigation folder', summary: 'A folder for the plant pages', danger: false, method: 'POST', body: { name: 'Plant' } }] },
    });
    expect(events[1]).toMatchObject({ type: 'proposal-result', status: 'applied', results: [{ action: 'Create a navigation folder', ok: true }] });
    expect([...rows.values()][0].status).toBe('applied');
  });

  it('changes nothing when the person declines or does not answer', async () => {
    for (const [answer, expected] of [['declined', /chose not to apply/], [null, /didn't answer/]] as const) {
      const { store } = memoryStore(answer);
      const events: AssistantEvent[] = [];
      let called = false;
      const propose = proposer({
        store, tenantId: 't', userId: 'u', emit: (e) => events.push(e), signal: new AbortController().signal, pollMs: 2, waitMs: 40,
        call: async () => ((called = true), { status: 201, body: {} }),
      });
      expect(await propose('x', change)).toMatch(expected);
      expect(called).toBe(false);
      expect(events.at(-1)).toMatchObject({ type: 'proposal-result', status: answer ?? 'expired' });
    }
  });
});
