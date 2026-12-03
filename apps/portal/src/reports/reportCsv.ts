import type { ReportResult, ReportSection } from "@thecaringplace/open-pantry-contracts";

type CsvRow = (string | number)[];
type ChartSection = Extract<ReportSection, { type: "chart" }>;
type ChartDataset = { label: string; values: (number | null)[] };

export function createReportCsv(result: ReportResult, facilityName: string): string {
  const metadata = [result.report.title, result.filters.from, result.filters.to, facilityName];
  const rows: CsvRow[] = [];

  for (const section of result.report.sections) {
    if (section.type === "table") {
      rows.push(
        [section.caption],
        ["report", "from", "through", "facility", ...section.columns.map(({ label }) => label)],
      );
      const matching = (result.datasets[section.query] ?? [])
        .filter(
          (row) =>
            !section.filter || csvTextValue(row[section.filter.field]) === section.filter.equals,
        )
        .slice(0, section.limit);
      for (const row of matching) {
        rows.push([...metadata, ...section.columns.map(({ key }) => csvFieldValue(row[key], key))]);
      }
      rows.push([]);
      continue;
    }

    if (section.type !== "chart") {
      continue;
    }

    const matching = (result.datasets[section.query] ?? []).filter(
      (row) => !section.filter || csvTextValue(row[section.filter.field]) === section.filter.equals,
    );
    const { labels, datasets } = getChartData(section, matching);
    rows.push([section.title]);
    rows.push([
      "report",
      "from",
      "through",
      "facility",
      "label",
      ...datasets.map(({ label }) => label),
    ]);
    for (const [index, label] of labels.entries()) {
      rows.push([...metadata, label, ...datasets.map(({ values }) => values[index] ?? "")]);
    }
    rows.push([]);
  }

  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return `\uFEFF${csv}\r\n`;
}

function getChartData(section: ChartSection, rows: Record<string, unknown>[]) {
  const labels = [...new Set(rows.map((row) => csvTextValue(row[section.labelField])))];
  const dynamicSeries = section.series.find(({ labelField }) => labelField !== undefined);

  if (dynamicSeries?.labelField) {
    const valuesBySeries = new Map<string, Map<string, number | null>>();
    for (const row of rows) {
      const seriesLabel = csvTextValue(row[dynamicSeries.labelField]);
      const label = csvTextValue(row[section.labelField]);
      let values = valuesBySeries.get(seriesLabel);
      if (!values) {
        values = new Map();
        valuesBySeries.set(seriesLabel, values);
      }
      values.set(label, csvNumericValue(row[dynamicSeries.valueField]));
    }

    return {
      labels,
      datasets: [...valuesBySeries].map(([label, values]) => ({
        label,
        values: labels.map((value) => values.get(value) ?? null),
      })),
    };
  }

  const datasets: ChartDataset[] = section.series.map((series) => ({
    label: series.label ?? "",
    values: rows.map((row) => csvNumericValue(row[series.valueField])),
  }));
  return { labels, datasets };
}

function csvNumericValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function csvTextValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "";
}

function csvFieldValue(value: unknown, key: string): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (key === "period" && typeof value === "string" && /^\d{4}-\d{2}$/.test(value)) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}-01T00:00:00Z`));
  }
  return csvTextValue(value);
}

function csvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
