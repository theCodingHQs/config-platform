import { describe, expect, it } from 'vitest';
import {
  buildGridStarterTemplate,
  describeGridStarter,
  GRID_STARTER_TEMPLATES,
  GridExportTemplateDefinitionSchema,
  planStarter,
  type StarterEntityInput,
} from '@config-platform/schema';

const entity: StarterEntityInput = {
  id: 'ent_job',
  name: 'job',
  label: 'Job',
  fields: [
    { id: 'f_code', name: 'code', label: 'Job code', type: 'text' },
    { id: 'f_notes', name: 'notes', label: 'Notes', type: 'text' },
    { id: 'f_status', name: 'status', label: 'Status', type: 'select' },
    { id: 'f_hours', name: 'hours', label: 'Hours', type: 'number', config: { scale: 1 } },
    { id: 'f_done_on', name: 'done_on', label: 'Done on', type: 'date' },
    { id: 'f_station', name: 'station', label: 'Station', type: 'reference' },
  ],
};
const bare: StarterEntityInput = { id: 'ent_bare', name: 'bare', label: 'Bare' };

describe('grid starter layouts', () => {
  it('offers a summary report, a register and a daily checklist', () => {
    expect(GRID_STARTER_TEMPLATES.map((s) => [s.id, s.category])).toEqual([
      ['summary', 'data'],
      ['register', 'data'],
      ['checklist', 'interactive'],
    ]);
  });

  it.each(GRID_STARTER_TEMPLATES)('$name is a valid template for any entity, even one without fields', ({ id }) => {
    for (const e of [entity, bare]) {
      const parsed = GridExportTemplateDefinitionSchema.safeParse(buildGridStarterTemplate(e, id));
      expect(parsed.success, JSON.stringify(parsed.error?.issues?.slice(0, 3))).toBe(true);
    }
  });

  it('builds on the fields that name, group, count and date a record (references hold ids, so not listed)', () => {
    const plan = planStarter(entity);
    expect([plan.title?.name, plan.category?.name, plan.amount?.name, plan.date.name]).toEqual(['code', 'status', 'hours', 'done_on']);
    expect(plan.table.map((f) => f.name)).toEqual(['code', 'status', 'done_on', 'hours', 'notes']);
    // Without a date field, records are placed by when they were created
    expect(planStarter(bare).date).toMatchObject({ name: 'created_at', label: 'Created', dateTime: true });
  });

  it('summary: figures, a breakdown with each group’s share, data bars and two charts, all for the From/To period', () => {
    const t = buildGridStarterTemplate(entity, 'summary');
    const sheet = t.sheets[0];
    expect(t.parameters.map((p) => [p.name, p.type, p.required])).toEqual([
      ['from', 'date', false],
      ['to', 'date', false],
    ]);
    // Every dataset is limited to the period
    for (const ds of t.datasets) {
      expect(ds.filters).toEqual([
        { fieldPath: 'done_on', operator: 'gte', parameterId: 'p_from' },
        { fieldPath: 'done_on', operator: 'lte', parameterId: 'p_to' },
      ]);
    }
    const groups = t.datasets.find((d) => d.id === 'ds_groups')!;
    expect(groups.groupBy).toEqual([{ fieldPath: 'status' }]);
    expect(groups.sort).toEqual([{ fieldPath: 'agg_records', direction: 'desc' }]);

    const region = sheet.regions[0];
    expect(region).toMatchObject({ datasetId: 'ds_groups', startRow: 24, endRow: 31 });
    expect(region.columns.map((c) => c.fieldId)).toEqual(['status', 'agg_records', 'agg_total', 'agg_average']);
    // Share columns divide by the figure cards above the table, which don't move when it grows
    expect(sheet.cells['24:2'].formula).toBe('IF($A$5>0,B25/$A$5,0)');
    expect(sheet.cells['24:4'].formula).toBe('IF($C$5>0,D25/$C$5,0)');
    expect(sheet.cells['4:0'].binding).toMatchObject({ datasetId: 'ds_totals', aggregateId: 'agg_records' });
    expect(sheet.cells['4:2'].binding).toMatchObject({ aggregateId: 'agg_total' });
    expect(sheet.cells['4:2'].numFmt).toBe('#,##0.0');
    expect(sheet.cells['32:1'].formula).toBe('SUM(B25:B32)');
    expect(sheet.cells['32:5'].formula).toBe('IF(MAX(B33:B33,0)>0,D33/MAX(B33:B33,1),0)');
    expect(sheet.conditionalFormats.map((cf) => [cf.type, cf.ref])).toEqual([
      ['dataBar', 'B25:B32'],
      ['dataBar', 'D25:D32'],
    ]);
    expect(t.charts?.map((c) => [c.type, c.source.kind === 'dataset' && c.source.datasetId])).toEqual([
      ['bar', 'ds_top_groups'],
      ['area', 'ds_trend'],
    ]);
    // Named after the template unless someone chooses otherwise
    expect(t.filenameExpression).toBe('');
  });

  it('summary without a group field breaks down by month, with one wide trend chart', () => {
    const t = buildGridStarterTemplate(bare, 'summary');
    expect(t.datasets.find((d) => d.id === 'ds_groups')!.groupBy).toEqual([{ fieldPath: 'created_at', dateBucket: 'month' }]);
    expect(t.charts).toHaveLength(1);
    expect(t.charts![0].anchor).toMatchObject({ startCol: 0, endCol: 7 });
  });

  it('register: the records newest first, totals under number columns, a data bar, header frozen', () => {
    const t = buildGridStarterTemplate(entity, 'register');
    const sheet = t.sheets[0];
    const list = t.datasets.find((d) => d.id === 'ds_register')!;
    expect(list.sort).toEqual([{ fieldPath: 'done_on', direction: 'desc' }]);
    expect(sheet.regions[0].columns.map((c) => c.displayLabel)).toEqual(['Job code', 'Status', 'Done on', 'Hours', 'Notes']);
    expect(sheet.cells['18:3']).toMatchObject({ formula: 'SUM(D9:D18)', numFmt: '#,##0.0' });
    expect(sheet.cells['18:0'].value).toBe('Total');
    expect(sheet.freezePanes).toEqual({ rowSplit: 8, colSplit: 0 });
    expect(sheet.conditionalFormats).toEqual([expect.objectContaining({ type: 'dataBar', ref: 'D9:D18' })]);
    // No sample data in the template: the rows are filled when exported
    for (let r = 8; r <= 17; r++) expect(sheet.cells[`${r}:0`].value ?? '').toBe('');
  });

  it('daily checklist: a row per record with a box per day, formulas over the boxes, and one target to type', () => {
    const t = buildGridStarterTemplate(entity, 'checklist');
    const sheet = t.sheets[0];
    expect(t.datasets[0]).toMatchObject({ fields: [{ id: 'item', fieldPath: 'code' }], sort: [{ fieldPath: 'code', direction: 'asc' }] });
    expect(sheet.regions[0]).toMatchObject({ startRow: 21, endRow: 21, columns: [{ col: 0, fieldId: 'item' }] });
    expect(sheet.dataValidations).toEqual([expect.objectContaining({ type: 'checkbox', ref: 'C22:AG22' })]);
    expect(sheet.cells['21:1'].formula).toBe('SUM(C22:AG22)');
    expect(sheet.cells['21:33'].formula).toBe('IF($C$4>0,MIN(1,ROUND(B22/$C$4,2)),0)');
    expect(sheet.cells['3:2']).toMatchObject({ value: 22 });
    expect(sheet.cells['3:2'].formula).toBeUndefined();
    expect(sheet.cells['3:0'].formula).toBe('COUNTA(A22:A22)');
    expect(sheet.cells['23:2'].formula).toBe('IF($A$4>0,ROUND(C23*100/$A$4,0),0)');
    expect(t.charts?.map((c) => c.type)).toEqual(['area', 'donut']);
    // No ticks are invented: the boxes start empty
    for (let c = 2; c <= 32; c++) expect(sheet.cells[`21:${c}`].value).toBe('');
    // Neutral words only
    expect(JSON.stringify(t)).not.toMatch(/machine|production|cnc|lathe/i);
  });

  it('says what each starter will use before it is applied', () => {
    expect(describeGridStarter(entity, 'summary')).toBe('Uses: groups by Status, totals Hours, period by Done on.');
    expect(describeGridStarter(entity, 'register')).toBe('Lists: Job code, Status, Done on, Hours and 1 more; newest Done on first, period by Done on.');
    expect(describeGridStarter(entity, 'checklist')).toBe('Rows: one per Job record, named by Job code; boxes for days 1–31.');
    expect(describeGridStarter(bare, 'summary')).toBe('Uses: groups by month of Created, period by Created.');
  });
});
