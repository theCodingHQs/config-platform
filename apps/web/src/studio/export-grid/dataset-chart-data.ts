/**
 * Real values for the dataset-sourced charts of a template, for the designer's "Preview with Data"
 * (they showed sample bars, "Cat A–D", even there). Each chart's dataset runs as a read-only
 * preview; its rows become the chart's categories and series.
 */
import type { ChartRenderData, GridChartDefinition, GridDatasetDefinition } from "@config-platform/schema";

type FetchRows = (dataset: GridDatasetDefinition) => Promise<{ rows?: Array<Record<string, unknown>> }>;

export function datasetRowsToChartData(chart: GridChartDefinition, rows: Array<Record<string, unknown>>): ChartRenderData | null {
  if (chart.source.kind !== "dataset") return null;
  const { category, series } = chart.source;
  // The category is a row key, or { fieldId } in the longer form
  const categoryKey = typeof category === "string" ? category : category?.fieldId;
  return {
    categories: rows.map((r) => (categoryKey ? String(r[categoryKey] ?? "") : "")),
    series: series.map((s, i) => ({
      name: s.name || `Series ${i + 1}`,
      color: s.color,
      type: s.type,
      data: rows.map((r) => {
        const n = Number(r[s.aggregateId ?? s.fieldId ?? ""]);
        return Number.isFinite(n) ? n : 0;
      }),
    })),
  };
}

/** Chart id → its data; a chart whose dataset fails to load keeps its placeholder */
export async function loadDatasetChartData(
  charts: GridChartDefinition[],
  datasets: GridDatasetDefinition[],
  fetchRows: FetchRows,
): Promise<Map<string, ChartRenderData>> {
  const entries = await Promise.all(
    charts.map(async (chart): Promise<[string, ChartRenderData] | null> => {
      if (chart.source.kind !== "dataset") return null;
      const datasetId = chart.source.datasetId;
      const dataset = datasets.find((d) => d.id === datasetId);
      if (!dataset) return null;
      try {
        const { rows = [] } = await fetchRows(dataset);
        const data = datasetRowsToChartData(chart, rows);
        return data ? [chart.id, data] : null;
      } catch {
        return null;
      }
    }),
  );
  return new Map(entries.filter((e): e is [string, ChartRenderData] => e !== null));
}
