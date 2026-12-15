import type { ReportSection } from "@thecaringplace/open-pantry-contracts";
import { reportNumericValue, reportTextValue } from "./reportValues.js";

type ChartSection = Extract<ReportSection, { type: "chart" }>;

export type ReportChartDataset = { label: string; values: (number | null)[] };

export function getReportChartData(section: ChartSection, rows: Record<string, unknown>[]) {
  const labels = [...new Set(rows.map((row) => reportTextValue(row[section.labelField])))];
  const dynamicSeries = section.series.find(({ labelField }) => labelField !== undefined);

  if (dynamicSeries?.labelField) {
    const valuesBySeries = new Map<string, Map<string, number | null>>();
    for (const row of rows) {
      const seriesLabel = reportTextValue(row[dynamicSeries.labelField]);
      const label = reportTextValue(row[section.labelField]);
      let values = valuesBySeries.get(seriesLabel);
      if (!values) {
        values = new Map();
        valuesBySeries.set(seriesLabel, values);
      }
      values.set(label, reportNumericValue(row[dynamicSeries.valueField]));
    }

    return {
      labels,
      datasets: [...valuesBySeries].map(([label, values]) => ({
        label,
        values: labels.map((value) => values.get(value) ?? null),
      })),
    };
  }

  const datasets: ReportChartDataset[] = section.series.map((series) => ({
    label: series.label ?? "",
    values: rows.map((row) => reportNumericValue(row[series.valueField])),
  }));
  return { labels, datasets };
}
