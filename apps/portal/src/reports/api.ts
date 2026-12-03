import {
  dailyActivityQuerySchema,
  dailyActivityResponseSchema,
  reportQuerySchema,
  reportResultSchema,
  reportsCatalogSchema,
  reportsConfigurationSchema,
  financialBudgetSchema,
  financialBudgetsSchema,
  financialBudgetsCurrentYearSchema,
  financialFiscalYearStartMonthSchema,
  financialOverviewSchema,
  financialCategoriesSchema,
  financialSummariesResponseSchema,
  financialSummaryImportResponseSchema,
  type DailyActivityQuery,
  type DailyActivityResponse,
  type ReportQuery,
  type ReportResult,
  type ReportsCatalog,
  type ReportsConfiguration,
  type FinancialBudget,
  type FinancialBudgets,
  type FinancialCategories,
  type FinancialOverview,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";

let reportsCatalogRequest: Promise<ReportsCatalog> | null = null;

export function getReportsCatalog(): Promise<ReportsCatalog> {
  reportsCatalogRequest ??= requestJson("/api/reports", {
    parser: (data) => reportsCatalogSchema.parse(data),
  }).catch((error: unknown) => {
    reportsCatalogRequest = null;
    throw error;
  });
  return reportsCatalogRequest;
}

export function getReport(reportId: string, query: ReportQuery): Promise<ReportResult> {
  const filters = reportQuerySchema.parse(query);
  const search = new URLSearchParams({
    from: filters.from,
    to: filters.to,
    ...(filters.facilityId ? { facilityId: filters.facilityId } : {}),
  });
  return requestJson(`/api/reports/${encodeURIComponent(reportId)}?${search}`, {
    parser: (data) => reportResultSchema.parse(data),
  });
}

export function getReportsConfiguration(): Promise<ReportsConfiguration> {
  return requestJson("/api/reports/configuration", {
    parser: (data) => reportsConfigurationSchema.parse(data),
  });
}

export function importReportsConfiguration(
  configuration: ReportsConfiguration,
): Promise<ReportsConfiguration> {
  return requestJson("/api/reports/configuration", {
    method: "PUT",
    body: JSON.stringify(reportsConfigurationSchema.parse(configuration)),
    parser: (data) => reportsConfigurationSchema.parse(data),
  }).then((saved) => {
    reportsCatalogRequest = null;
    return saved;
  });
}

export function getDailyActivity(query: DailyActivityQuery): Promise<DailyActivityResponse> {
  const filters = dailyActivityQuerySchema.parse(query);
  const search = new URLSearchParams({ from: filters.from, to: filters.to });
  return requestJson(`/api/reports/daily-activity?${search}`, {
    parser: (data) => dailyActivityResponseSchema.parse(data),
  });
}

export function getFinancialBudgets(): Promise<FinancialBudgets> {
  return requestJson("/api/financials/budgets", {
    parser: (data) => financialBudgetsSchema.parse(data),
  });
}

export function getFinancialOverview(): Promise<FinancialOverview> {
  return requestJson("/api/financials/overview", {
    parser: (data) => financialOverviewSchema.parse(data),
  });
}

export function saveFinancialBudget(budget: FinancialBudget): Promise<FinancialBudgets> {
  return requestJson("/api/financials/budgets", {
    method: "PUT",
    body: JSON.stringify(financialBudgetSchema.parse(budget)),
    parser: (data) => financialBudgetsSchema.parse(data),
  });
}

export function setCurrentFinancialBudget(year: number): Promise<FinancialBudgets> {
  const body = financialBudgetsCurrentYearSchema.parse({ year });
  return requestJson("/api/financials/budgets/current-year", {
    method: "PUT",
    body: JSON.stringify(body),
    parser: (data) => financialBudgetsSchema.parse(data),
  });
}

export function setFinancialFiscalYearStartMonth(startMonth: number): Promise<FinancialBudgets> {
  const body = financialFiscalYearStartMonthSchema.parse({ startMonth });
  return requestJson("/api/financials/fiscal-year-start-month", {
    method: "PUT",
    body: JSON.stringify(body),
    parser: (data) => financialBudgetsSchema.parse(data),
  });
}

export function deleteFinancialBudget(year: number): Promise<FinancialBudgets> {
  return requestJson(`/api/financials/budgets/${year}`, {
    method: "DELETE",
    parser: (data) => financialBudgetsSchema.parse(data),
  });
}

export function getFinancialCategories(): Promise<FinancialCategories> {
  return requestJson("/api/financials/categories", {
    parser: (data) => financialCategoriesSchema.parse(data),
  });
}

export function saveFinancialCategories(
  categories: FinancialCategories,
): Promise<FinancialCategories> {
  return requestJson("/api/financials/categories", {
    method: "PUT",
    body: JSON.stringify(financialCategoriesSchema.parse(categories)),
    parser: (data) => financialCategoriesSchema.parse(data),
  });
}

export async function getFinancialSummaries(query: {
  year: number;
  type: "income" | "expense";
}): Promise<FinancialSummaryRow[]> {
  const search = new URLSearchParams({ year: String(query.year), type: query.type });
  const response = await requestJson(`/api/financials/summaries?${search}`, {
    parser: (data) => financialSummariesResponseSchema.parse(data),
  });
  return response.summaries;
}

export function importFinancialSummaries(
  rows: FinancialSummaryRow[],
): Promise<{ imported: number }> {
  return requestJson("/api/financials/summaries/import", {
    method: "POST",
    body: JSON.stringify({ rows }),
    parser: (data) => financialSummaryImportResponseSchema.parse(data),
  });
}
