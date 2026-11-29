import { describe, it, expect, vi } from 'vitest';
import type { GridChartDefinition, GridDatasetDefinition } from '@config-platform/schema';
import { loadDatasetChartData } from '../src/studio/export-grid/dataset-chart-data';

const chart = (id: string, datasetId: string, category: any): GridChartDefinition => ({
  id, title: id, type: 'bar',
  source: { kind: 'dataset', datasetId, category, series: [{ aggregateId: 'agg_records', name: 'Records', color: '#6366F1' }] },
  anchor: { sheetId: 's', startRow: 0, endRow: 10, startCol: 0, endCol: 4 }, options: {},
} as GridChartDefinition);
const ds = (id: string): GridDatasetDefinition => ({ id, name: id, source: { baseEntityId: 'e', joins: [] }, fields: [], filters: [], sort: [], groupBy: [{ fieldPath: 'status' }], aggregates: [{ id: 'agg_records', name: 'Records', fn: 'count' }], having: [] });

describe('dataset charts in Preview with Data', () => {
  it('turns each chart dataset’s rows into its categories and series; a failing one keeps its placeholder', async () => {
    const fetchRows = vi.fn(async (d: GridDatasetDefinition) => {
      if (d.id === 'ds_broken') throw new Error('offline');
      return { rows: [{ status: 'Open', agg_records: '4' }, { status: 'Done', agg_records: 2 }] };
    });
    const range = { ...chart('c_range', '', 'x'), source: { kind: 'range', sheetId: 's', categoryRange: 'A1:A2', series: [] } } as GridChartDefinition;
    const data = await loadDatasetChartData(
      [chart('c1', 'ds_status', 'status'), chart('c2', 'ds_status', { fieldId: 'status' }), chart('c3', 'ds_broken', 'status'), range],
      [ds('ds_status'), ds('ds_broken')],
      fetchRows,
    );
    expect(data.get('c1')).toEqual({ categories: ['Open', 'Done'], series: [{ name: 'Records', color: '#6366F1', type: undefined, data: [4, 2] }] });
    expect(data.get('c2')?.categories).toEqual(['Open', 'Done']);
    expect(data.has('c3')).toBe(false);
    expect(data.has('c_range')).toBe(false);
  });
});
