import { useEffect, useMemo, useState } from "preact/hooks";
import type {
  PublicReportDefinition,
  ReportQuery,
  ReportResult,
  ReportSection,
  ReportsCatalog,
} from "@thecaringplace/open-pantry-contracts";
import {
  Notice,
  PrimaryActionLink,
  Button,
  RequiredIndicator,
} from "@thecaringplace/open-pantry-ui";
import { Download, FileDown } from "lucide-preact";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { Table, TableHead } from "../components/Table.js";
import { ReportChart } from "./ReportChart.js";
import { createReportCsv } from "./reportCsv.js";
import { getReport, getReportsCatalog } from "./api.js";
import { useRecentItem } from "../home/useRecentItem.js";

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const currencyFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const chartColors = ["#d24700", "#0f766e", "#2563eb", "#7c3aed", "#b45309"];
const emptyReportRows: Record<string, unknown>[] = [];

export default function ReportsPage({
  reportId,
  access = [],
}: {
  reportId?: string;
  access?: string[];
}) {
  useRecentItem(
    reportId
      ? {
          type: "report",
          id: reportId,
          link: `/portal/reports/${encodeURIComponent(reportId)}`,
        }
      : null,
  );
  const [catalog, setCatalog] = useState<ReportsCatalog | null>(null);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [filters, setFilters] = useState<ReportQuery>(defaultFilters());
  const [appliedFilters, setAppliedFilters] = useState<ReportQuery>(defaultFilters());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedReport = catalog?.reports.find(({ id }) => id === reportId);
  const facilityName =
    catalog?.facilities.find(({ id }) => id === appliedFilters.facilityId)?.name ??
    "All facilities";
  const isFinancialReport =
    selectedReport?.id === "financial-performance" ||
    selectedReport?.id === "annual-financial-performance";
  const reportScope = isFinancialReport ? "Organization-wide" : facilityName;
  const canManageOperations = access.includes("manageOperations");

  useEffect(() => {
    void getReportsCatalog()
      .then(setCatalog)
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Unable to load reports."),
      );
  }, []);

  useEffect(() => {
    const request = { active: true };
    if (!reportId) {
      setResult(null);
    } else {
      setLoading(true);
      setError(null);
      void (async () => {
        try {
          const report = await getReport(reportId, appliedFilters);
          if (request.active) {
            setResult(report);
          }
        } catch (reason) {
          if (request.active) {
            setError(reason instanceof Error ? reason.message : "Unable to run this report.");
          }
        } finally {
          if (request.active) {
            setLoading(false);
          }
        }
      })();
    }
    return () => {
      request.active = false;
    };
  }, [reportId, appliedFilters]);

  function updateFilter(key: keyof ReportQuery, value: string) {
    setFilters((current) => {
      if (key === "facilityId") {
        const { facilityId: _facilityId, ...withoutFacility } = current;
        return value ? { ...withoutFacility, facilityId: value } : withoutFacility;
      }
      return { ...current, [key]: value };
    });
  }

  if (!reportId) {
    return (
      <section class="space-y-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <PageHeading title="Reports" />
        </div>
        {error && (
          <Notice tone="warning" role="alert">
            {error}
          </Notice>
        )}
        {catalog && catalog.reports.length > 0 && (
          <div class="grid gap-4 md:grid-cols-2">
            {catalog.reports.map((report) => (
              <ReportCard key={report.id} report={report} />
            ))}
          </div>
        )}
        {catalog && catalog.reports.length === 0 && <Notice>No reports are configured yet.</Notice>}
        {!catalog && !error && <p class="text-sm text-slate-500">Loading reports…</p>}
      </section>
    );
  }

  if (catalog && !selectedReport) {
    return (
      <Notice tone="warning" role="alert">
        That report is not available.
      </Notice>
    );
  }

  return (
    <section class="space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <PageHeading title={selectedReport?.title ?? "Report"} />
          {selectedReport && (
            <p class="mt-2 max-w-3xl text-sm leading-6 text-slate-600 print:hidden">
              {selectedReport.description}
            </p>
          )}
        </div>
        <div class="flex gap-2 print:hidden">
          {canManageOperations && (
            <Button
              variant="secondary"
              disabled={!result || loading}
              onClick={() => {
                if (result) {
                  downloadCsv(result, reportScope);
                }
              }}
              type="button"
            >
              <Download aria-hidden="true" size={16} /> Export CSV
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={!result || loading}
            onClick={() => window.print()}
            type="button"
          >
            <FileDown aria-hidden="true" size={16} /> Save as PDF
          </Button>
        </div>
      </div>

      <AdminCard class="print:hidden">
        <form
          class={`grid gap-4 sm:grid-cols-2 ${isFinancialReport ? "lg:grid-cols-[1fr_1fr_auto]" : "lg:grid-cols-[1fr_1fr_1.5fr_auto]"}`}
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedFilters(filters);
          }}
        >
          <label class="grid gap-1 text-sm font-semibold text-slate-700" for="report-from">
            <span>
              From
              <RequiredIndicator />
            </span>
            <input
              class="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
              id="report-from"
              max={filters.to}
              onInput={(event) => updateFilter("from", event.currentTarget.value)}
              required
              type="date"
              value={filters.from}
            />
          </label>
          <label class="grid gap-1 text-sm font-semibold text-slate-700" for="report-to">
            <span>
              Through
              <RequiredIndicator />
            </span>
            <input
              class="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
              id="report-to"
              min={filters.from}
              onInput={(event) => updateFilter("to", event.currentTarget.value)}
              required
              type="date"
              value={filters.to}
            />
          </label>
          {!isFinancialReport && (
            <label class="grid gap-1 text-sm font-semibold text-slate-700" for="report-facility">
              Facility
              <select
                class="min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-normal"
                id="report-facility"
                onChange={(event) => updateFilter("facilityId", event.currentTarget.value)}
                value={filters.facilityId ?? ""}
              >
                <option value="">All facilities</option>
                {catalog?.facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button variant="primary" class="self-end" disabled={loading} type="submit">
            {loading ? "Loading…" : "Run"}
          </Button>
        </form>
      </AdminCard>

      {error && (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
      )}
      {loading && <p class="text-sm text-slate-500">Preparing report…</p>}
      {result && (
        <>
          <p class="text-sm text-slate-600">
            {isFinancialReport
              ? `Year range ${result.filters.from.slice(0, 4)}–${result.filters.to.slice(0, 4)}`
              : `${formatDate(result.filters.from)} – ${formatDate(result.filters.to)} · ${reportScope}`}
            {isFinancialReport && <span class="ml-2">· {reportScope}</span>}
            <span class="ml-2 text-xs text-slate-500 print:hidden">
              Generated {new Date(result.generatedAt).toLocaleString()}
            </span>
          </p>
          <div class="space-y-5">
            {result.report.sections.map((section, index) => {
              if (section.type === "heading") {
                return (
                  <h2
                    class={`border-b-2 border-orange-700 pb-2 text-xl font-bold text-slate-900 print:break-after-avoid ${["Income", "Expenses", "Summary"].includes(section.title) ? "print:break-before-page" : ""}`}
                    key={`heading-${index}`}
                  >
                    {section.title}
                  </h2>
                );
              }

              if (section.type === "chart") {
                if (index > 0 && result.report.sections[index - 1]?.type === "chart") {
                  return null;
                }

                const charts: Extract<ReportSection, { type: "chart" }>[] = [];
                for (
                  let chartIndex = index;
                  chartIndex < result.report.sections.length;
                  chartIndex++
                ) {
                  const candidate = result.report.sections[chartIndex];
                  if (candidate?.type !== "chart") {
                    break;
                  }
                  charts.push(candidate);
                }

                if (charts.length === 1) {
                  return (
                    <ReportSectionView
                      key={`chart-${index}`}
                      section={section}
                      datasets={result.datasets}
                    />
                  );
                }

                return (
                  <div key={`chart-grid-${index}`} class="grid gap-5 md:grid-cols-2">
                    {charts.map((chart, chartIndex) => (
                      <ReportSectionView
                        key={`chart-${index}-${chartIndex}`}
                        section={chart}
                        datasets={result.datasets}
                      />
                    ))}
                  </div>
                );
              }

              if (section.type === "table") {
                return (
                  <ReportSectionView
                    key={`${section.type}-${index}`}
                    section={section}
                    datasets={result.datasets}
                  />
                );
              }

              if (index > 0 && result.report.sections[index - 1]?.type === "metric") {
                return null;
              }

              const metrics: Extract<ReportSection, { type: "metric" }>[] = [];
              for (
                let metricIndex = index;
                metricIndex < result.report.sections.length;
                metricIndex++
              ) {
                const candidate = result.report.sections[metricIndex];
                if (candidate?.type !== "metric") {
                  break;
                }
                metrics.push(candidate);
              }
              const metricGroups =
                metrics.length === 5 ? [metrics.slice(0, 2), metrics.slice(2)] : [metrics];

              return (
                <div key={`metric-grid-${index}`} class="space-y-4">
                  {metricGroups.map((group, groupIndex) => {
                    let metricColumns: string;
                    if (group.length === 1) {
                      metricColumns = "lg:grid-cols-1";
                    } else if (group.length === 2) {
                      metricColumns = "lg:grid-cols-2";
                    } else if (group.length === 3) {
                      metricColumns = "lg:grid-cols-3";
                    } else {
                      metricColumns = "lg:grid-cols-3 xl:grid-cols-4";
                    }

                    return (
                      <div
                        key={`metric-grid-${index}-${groupIndex}`}
                        class={`grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 ${metricColumns}`}
                      >
                        {group.map((metric, metricIndex) => (
                          <ReportSectionView
                            key={`metric-${index}-${groupIndex}-${metricIndex}`}
                            section={metric}
                            datasets={result.datasets}
                          />
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function ReportCard({ report }: { report: PublicReportDefinition }) {
  return (
    <AdminCard class="flex flex-col gap-3">
      <h2 class="text-lg font-semibold text-slate-900">{report.title}</h2>
      <p class="flex-1 text-sm leading-6 text-slate-600">{report.description}</p>
      <div class="mt-2 self-start">
        <PrimaryActionLink href={`/portal/reports/${report.id}`}>Open report</PrimaryActionLink>
      </div>
    </AdminCard>
  );
}

function ReportSectionView({
  section,
  datasets,
}: {
  section: Exclude<ReportSection, { type: "heading" }>;
  datasets: ReportResult["datasets"];
}) {
  const rows = datasets[section.query] ?? emptyReportRows;
  const sectionRows = useMemo(() => {
    const filter = section.filter;
    return filter ? rows.filter((row) => textValue(row[filter.field]) === filter.equals) : rows;
  }, [rows, section]);

  if (section.type === "metric") {
    const raw = sectionRows[0]?.[section.valueField];
    const value = typeof raw === "number" ? raw : Number(raw);
    return (
      <AdminCard class="space-y-1 print:break-inside-avoid">
        <p
          class={`font-medium text-slate-600 ${section.format === "currency" ? "text-xs uppercase tracking-wide" : "text-sm"}`}
        >
          {section.label}
        </p>
        <p class="text-2xl font-bold tabular-nums text-slate-950">
          {Number.isFinite(value) ? formatMetric(value, section.format) : "—"}
        </p>
      </AdminCard>
    );
  }

  if (section.type === "chart") {
    const labels = [...new Set(sectionRows.map((row) => textValue(row[section.labelField])))];
    const dynamicSeries = section.series.find(({ labelField }) => labelField !== undefined);
    if (dynamicSeries?.labelField) {
      const valuesBySeries = new Map<string, Map<string, number | null>>();
      for (const row of sectionRows) {
        const seriesLabel = textValue(row[dynamicSeries.labelField]);
        const label = textValue(row[section.labelField]);
        let values = valuesBySeries.get(seriesLabel);
        if (!values) {
          values = new Map();
          valuesBySeries.set(seriesLabel, values);
        }
        values.set(label, numericValue(row[dynamicSeries.valueField]));
      }

      return (
        <ReportChart
          title={section.title}
          type={section.chartType}
          indexAxis={section.indexAxis}
          labels={labels}
          datasets={[...valuesBySeries].map(([label, values], index) => ({
            label,
            values: labels.map((value) => values.get(value) ?? null),
            color: chartColors[index % chartColors.length] ?? chartColors[0] ?? "#d24700",
          }))}
        />
      );
    }

    return (
      <ReportChart
        title={section.title}
        type={section.chartType}
        indexAxis={section.indexAxis}
        labels={labels}
        datasets={section.series.map((series, index) => ({
          label: series.label ?? "",
          values: sectionRows.map((row) => numericValue(row[series.valueField])),
          color: chartColors[index % chartColors.length] ?? chartColors[0] ?? "#d24700",
        }))}
      />
    );
  }

  const visibleRows = sectionRows.slice(0, section.limit);
  return (
    <Table
      wrapperClass="overflow-x-auto rounded-xl border border-slate-200 bg-white print:overflow-visible"
      class="print:w-full print:text-xs"
    >
      <caption class="px-4 py-3 text-left text-base font-semibold text-slate-900">
        {section.caption}
      </caption>
      <TableHead>
        <tr>
          {section.columns.map((column) => (
            <th class="whitespace-nowrap px-4 py-3" scope="col" key={column.key}>
              {column.label}
            </th>
          ))}
        </tr>
      </TableHead>
      <tbody class="divide-y divide-slate-100">
        {visibleRows.length ? (
          visibleRows.map((row, rowIndex) => (
            <tr key={`${rowIndex}-${textValue(row[section.columns[0]?.key ?? ""])}`}>
              {section.columns.map((column) => (
                <td class="whitespace-nowrap px-4 py-3 text-slate-700" key={column.key}>
                  {formatCell(row[column.key], column.format, column.key)}
                </td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td class="px-4 py-4 text-slate-500" colSpan={section.columns.length}>
              No records in this period.
            </td>
          </tr>
        )}
      </tbody>
    </Table>
  );
}

function defaultFilters(): ReportQuery {
  const now = new Date();
  return { from: `${now.getFullYear()}-01-01`, to: localDate(now) };
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

function numericValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function textValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "";
}

function formatMetric(value: number, format: "number" | "decimal" | "currency" | "percent") {
  if (format === "currency") {
    return currencyFormat.format(value);
  }
  if (format === "percent") {
    return `${numberFormat.format(value)}%`;
  }
  return numberFormat.format(value);
}

function formatCell(
  value: unknown,
  format: "text" | "number" | "currency" | "percent",
  key: string,
): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (format !== "text") {
    const number = numericValue(value);
    if (number === null) {
      return "—";
    }
    if (format === "currency") {
      return currencyFormat.format(number);
    }
    if (format === "percent") {
      return `${numberFormat.format(number)}%`;
    }
    return numberFormat.format(number);
  }
  if (key === "period" && typeof value === "string" && /^\d{4}-\d{2}$/.test(value)) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}-01T00:00:00Z`));
  }
  return textValue(value);
}

function downloadCsv(result: ReportResult, facilityName: string) {
  const blob = new Blob([createReportCsv(result, facilityName)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${result.report.id}-${result.filters.from}-to-${result.filters.to}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
