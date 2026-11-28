import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { GridDatasetDefinition, GridParameterDefinition } from '@config-platform/schema';
import { DatasetRowsEditor } from '../src/studio/export-grid/DatasetRowsEditor';
import { datasetFieldOptions } from '../src/studio/export-grid/dataset-field-options';
import { DatasetGroupingEditor, groupLabel } from '../src/studio/export-grid/DatasetGroupingEditor';
import { GroupedRowFields } from '../src/studio/export-grid/GroupedRowFields';

const entities = [
  {
    id: 'ent_log',
    name: 'log',
    label: 'Log',
    fields: [
      { id: 'f_units', name: 'units', label: 'Units', type: 'number' },
      { id: 'f_status', name: 'status', label: 'Status', type: 'text' },
      { id: 'f_item', name: 'item', label: 'Item', type: 'reference', config: { targetEntityId: 'ent_item' } },
    ],
  },
  { id: 'ent_item', name: 'item', label: 'Item', fields: [{ id: 'f_name', name: 'name', label: 'Name', type: 'text' }] },
];

const baseDataset: GridDatasetDefinition = {
  id: 'ds_1',
  name: 'Logs',
  source: { baseEntityId: 'ent_log', joins: [{ id: 'j1', name: 'item', referenceFieldId: 'f_item', targetEntityId: 'ent_item', joinType: 'left' }] },
  fields: [],
  filters: [],
  sort: [],
  groupBy: [],
  aggregates: [{ id: 'agg_total', name: 'Total units', fn: 'sum', fieldPath: 'units' }],
  having: [],
};

const parameters: GridParameterDefinition[] = [
  { id: 'p_status', name: 'status', label: 'Status', type: 'text', required: false },
  { id: 'p_period', name: 'period', label: 'Period', type: 'date_range', required: false },
];

function Harness({ onDataset }: { onDataset: (ds: GridDatasetDefinition) => void }) {
  const [dataset, setDataset] = useState(baseDataset);
  return (
    <DatasetRowsEditor
      dataset={dataset}
      fields={datasetFieldOptions(dataset, entities)}
      parameters={parameters}
      onChange={(updater) =>
        setDataset((prev) => {
          const next = updater(prev);
          onDataset(next);
          return next;
        })
      }
    />
  );
}

describe('dataset field options', () => {
  it('lists base fields, record dates and joined fields with the paths the query resolves', () => {
    const paths = datasetFieldOptions(baseDataset, entities).map((f) => [f.path, f.label]);
    expect(paths).toEqual(
      expect.arrayContaining([
        ['units', 'Units'],
        ['created_at', 'Created'],
        ['item.name', 'item › Name'],
        ['item.created_at', 'item › Created'],
      ]),
    );
  });

  it('builds chained join paths through the parent join', () => {
    const chained: GridDatasetDefinition = {
      ...baseDataset,
      source: {
        ...baseDataset.source,
        joins: [...baseDataset.source.joins, { id: 'j2', name: 'owner', referenceFieldId: 'f_owner', targetEntityId: 'ent_item', parentJoinId: 'j1', joinType: 'left' }],
      },
    };
    expect(datasetFieldOptions(chained, entities).map((f) => f.path)).toContain('item.owner.name');
  });
});

describe('DatasetRowsEditor', () => {
  it('adds a filter with a typed fixed value, then switches it to a parameter', () => {
    let latest = baseDataset;
    render(<Harness onDataset={(ds) => (latest = ds)} />);

    fireEvent.click(screen.getByTestId('add-filter-btn'));
    expect(latest.filters).toEqual([{ fieldPath: 'units', operator: 'eq' }]);

    fireEvent.change(screen.getByTestId('filter-operator-0'), { target: { value: 'gte' } });
    fireEvent.change(screen.getByTestId('filter-value-0'), { target: { value: '25' } });
    // A number field keeps a number, so the query compares numbers
    expect(latest.filters[0]).toEqual({ fieldPath: 'units', operator: 'gte', value: 25 });

    fireEvent.change(screen.getByTestId('filter-field-0'), { target: { value: 'status' } });
    // "at least" doesn't fit text, so the condition starts again from "is" with no value
    expect(latest.filters[0]).toEqual({ fieldPath: 'status', operator: 'eq', parameterId: undefined });

    fireEvent.change(screen.getByTestId('filter-source-0'), { target: { value: 'p_status' } });
    expect(latest.filters[0]).toMatchObject({ fieldPath: 'status', operator: 'eq', parameterId: 'p_status', value: undefined });
    // A range parameter is only offered for "is between"
    expect(screen.queryByRole('option', { name: 'Parameter: Period' })).toBeNull();
    expect(screen.queryByTestId('filter-value-0')).toBeNull();
  });

  it('keeps a range as two values and a list as an array', () => {
    let latest = baseDataset;
    render(<Harness onDataset={(ds) => (latest = ds)} />);
    fireEvent.click(screen.getByTestId('add-filter-btn'));

    fireEvent.change(screen.getByTestId('filter-operator-0'), { target: { value: 'between' } });
    fireEvent.change(screen.getByTestId('filter-value-0'), { target: { value: '5' } });
    fireEvent.change(screen.getByTestId('filter-value-to-0'), { target: { value: '10' } });
    expect(latest.filters[0].value).toEqual([5, 10]);

    fireEvent.change(screen.getByTestId('filter-operator-0'), { target: { value: 'in' } });
    expect(latest.filters[0].value).toBeUndefined();
    fireEvent.change(screen.getByTestId('filter-value-0'), { target: { value: '1, 2, 3' } });
    expect(latest.filters[0].value).toEqual([1, 2, 3]);

    fireEvent.change(screen.getByTestId('filter-operator-0'), { target: { value: 'is_null' } });
    expect(latest.filters[0]).toMatchObject({ operator: 'is_null', value: undefined });
    expect(screen.queryByTestId('filter-source-0')).toBeNull();
  });

  it('sorts by fields or totals and limits the rows', () => {
    let latest = baseDataset;
    render(<Harness onDataset={(ds) => (latest = ds)} />);

    fireEvent.click(screen.getByTestId('add-sort-btn'));
    fireEvent.change(screen.getByTestId('sort-field-0'), { target: { value: 'agg_total' } });
    fireEvent.change(screen.getByTestId('sort-direction-0'), { target: { value: 'desc' } });
    fireEvent.click(screen.getByRole('button', { name: /Then Sort By/ }));
    expect(latest.sort).toEqual([
      { fieldPath: 'agg_total', direction: 'desc' },
      { fieldPath: 'units', direction: 'asc' },
    ]);

    fireEvent.change(screen.getByTestId('dataset-limit'), { target: { value: '10' } });
    expect(latest.limit).toBe(10);
    fireEvent.change(screen.getByTestId('dataset-limit'), { target: { value: '999999' } });
    expect(latest.limit).toBe(10000);
    fireEvent.change(screen.getByTestId('dataset-limit'), { target: { value: '' } });
    expect(latest.limit).toBeUndefined();
  });
});

describe('DatasetGroupingEditor', () => {
  function GroupHarness({ onDataset }: { onDataset: (ds: GridDatasetDefinition) => void }) {
    const [dataset, setDataset] = useState(baseDataset);
    return (
      <DatasetGroupingEditor
        dataset={dataset}
        fields={datasetFieldOptions(dataset, entities)}
        onChange={(updater) =>
          setDataset((prev) => {
            const next = updater(prev);
            onDataset(next);
            return next;
          })
        }
      />
    );
  }

  it('groups by a field, and a date field by day, week or month', () => {
    let latest = baseDataset;
    render(<GroupHarness onDataset={(ds) => (latest = ds)} />);

    fireEvent.click(screen.getByTestId('add-group-btn'));
    expect(latest.groupBy).toEqual([{ fieldPath: 'units' }]);
    // A number has no time bucket
    expect(screen.queryByTestId('group-bucket-0')).toBeNull();

    fireEvent.change(screen.getByTestId('group-field-0'), { target: { value: 'created_at' } });
    expect(latest.groupBy).toEqual([{ fieldPath: 'created_at', dateBucket: 'day' }]);
    fireEvent.change(screen.getByTestId('group-bucket-0'), { target: { value: 'month' } });
    expect(latest.groupBy).toEqual([{ fieldPath: 'created_at', dateBucket: 'month' }]);
    expect(groupLabel(latest.groupBy[0], datasetFieldOptions(latest, entities))).toBe('Created by month');

    fireEvent.click(screen.getByRole('button', { name: /Then Group By/ }));
    fireEvent.change(screen.getByTestId('group-field-1'), { target: { value: 'item.name' } });
    expect(latest.groupBy[1]).toEqual({ fieldPath: 'item.name', dateBucket: undefined });

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove grouping' })[0]);
    expect(latest.groupBy.map((g) => g.fieldPath)).toEqual(['item.name']);
  });

  it('offers each grouping and each total as a region column of a grouped dataset', () => {
    const added: Array<[string, string]> = [];
    const grouped = { ...baseDataset, groupBy: [{ fieldPath: 'created_at', dateBucket: 'week' as const }] };
    render(
      <GroupedRowFields
        dataset={grouped}
        fields={datasetFieldOptions(grouped, entities)}
        canAddToRegion
        onAddToRegion={(id, label) => added.push([id, label])}
      />,
    );
    fireEvent.click(screen.getByTestId('group-region-created_at'));
    fireEvent.click(screen.getByTestId('group-region-agg_total'));
    // The keys a grouped dataset row has: the grouping's path and the total's id
    expect(added).toEqual([
      ['created_at', 'Created by week'],
      ['agg_total', 'Total units'],
    ]);
  });

  it('shows nothing for a dataset that is not grouped', () => {
    const { container } = render(<GroupedRowFields dataset={baseDataset} fields={[]} canAddToRegion onAddToRegion={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
