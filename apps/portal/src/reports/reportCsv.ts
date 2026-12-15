import type { ReportResult } from "@thecaringplace/open-pantry-contracts";
import { getReportChartData } from "./reportChartData.js";
import { formatReportTextValue, reportTextValue } from "./reportValues.js";

type CsvRow = (string | number)[];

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
            !section.filter || reportTextValue(row[section.filter.field]) === section.filter.equals,
        )
        .slice(0, section.limit);
      for (const row of matching) {
        rows.push([
          ...metadata,
          ...section.columns.map(({ key }) => formatReportTextValue(row[key], key)),
        ]);
      }
      rows.push([]);
      continue;
    }

    if (section.type !== "chart") {
      continue;
    }

    const matching = (result.datasets[section.query] ?? []).filter(
      (row) =>
        !section.filter || reportTextValue(row[section.filter.field]) === section.filter.equals,
    );
    const { labels, datasets } = getReportChartData(section, matching);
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

function csvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
