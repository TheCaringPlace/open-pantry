import {
  dailyActivityQuerySchema,
  reportQuerySchema,
  type DailyActivityQuery,
  type DailyActivityResponse,
  type ReportQuery,
  type ReportResult,
  type ReportsCatalog,
  type ReportsConfigurationResponse,
  type ReportsConfigurationInput,
  type FinancialBudgets,
  type FinancialCategories,
  type FinancialCategoriesInput,
  type FinancialBudgetInput,
  type FinancialBudgetsCurrentYearInput,
  type FinancialFiscalYearStartMonthInput,
  type FinancialOverview,
  type FinancialSummaryImportInput,
  type FinancialSummaryQuery,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

let reportsCatalogRequest: Promise<ReportsCatalog> | null = null;
export type ReportsConfiguration = ReportsConfigurationResponse;

export function getReportsCatalog(): Promise<ReportsCatalog> {
  reportsCatalogRequest ??= pantryApiClient
    .GET("/api/reports")
    .then(unwrapApiResponse)
    .catch((error: unknown) => {
      reportsCatalogRequest = null;
      throw error;
    });
  return reportsCatalogRequest;
}

export function getReport(reportId: string, query: ReportQuery): Promise<ReportResult> {
  const filters = reportQuerySchema.parse(query);
  return pantryApiClient
    .GET("/api/reports/{reportId}", {
      params: {
        path: { reportId },
        query: {
          from: filters.from,
          to: filters.to,
          ...(filters.facilityId ? { facilityId: filters.facilityId } : {}),
        },
      },
    })
    .then(unwrapApiResponse);
}

export function getReportsConfiguration(): Promise<ReportsConfiguration> {
  return pantryApiClient.GET("/api/reports/configuration").then(unwrapApiResponse);
}

export function importReportsConfiguration(
  configuration: ReportsConfigurationInput,
): Promise<ReportsConfiguration> {
  return pantryApiClient
    .PUT("/api/reports/configuration", { body: configuration })
    .then(unwrapApiResponse)
    .then((saved) => {
      reportsCatalogRequest = null;
      return saved;
    });
}

export function getDailyActivity(query: DailyActivityQuery): Promise<DailyActivityResponse> {
  const filters = dailyActivityQuerySchema.parse(query);
  return pantryApiClient
    .GET("/api/reports/daily-activity", {
      params: { query: { from: filters.from, to: filters.to } },
    })
    .then(unwrapApiResponse);
}

export function getFinancialBudgets(): Promise<FinancialBudgets> {
  return pantryApiClient.GET("/api/financials/budgets").then(unwrapApiResponse);
}

export function getFinancialOverview(): Promise<FinancialOverview> {
  return pantryApiClient.GET("/api/financials/overview").then(unwrapApiResponse);
}

export function saveFinancialBudget(budget: FinancialBudgetInput): Promise<FinancialBudgets> {
  return pantryApiClient.PUT("/api/financials/budgets", { body: budget }).then(unwrapApiResponse);
}

export function setCurrentFinancialBudget(year: number): Promise<FinancialBudgets> {
  const body: FinancialBudgetsCurrentYearInput = { year };
  return pantryApiClient
    .PUT("/api/financials/budgets/current-year", { body })
    .then(unwrapApiResponse);
}

export function setFinancialFiscalYearStartMonth(startMonth: number): Promise<FinancialBudgets> {
  const body: FinancialFiscalYearStartMonthInput = { startMonth };
  return pantryApiClient
    .PUT("/api/financials/fiscal-year-start-month", { body })
    .then(unwrapApiResponse);
}

export function deleteFinancialBudget(year: number): Promise<FinancialBudgets> {
  return pantryApiClient
    .DELETE("/api/financials/budgets/{year}", { params: { path: { year } } })
    .then(unwrapApiResponse);
}

export function getFinancialCategories(): Promise<FinancialCategories> {
  return pantryApiClient.GET("/api/financials/categories").then(unwrapApiResponse);
}

export function saveFinancialCategories(
  categories: FinancialCategoriesInput,
): Promise<FinancialCategories> {
  return pantryApiClient
    .PUT("/api/financials/categories", { body: categories })
    .then(unwrapApiResponse);
}

export async function getFinancialSummaries(
  query: FinancialSummaryQuery,
): Promise<FinancialSummaryRow[]> {
  const response = await pantryApiClient
    .GET("/api/financials/summaries", {
      params: { query: { year: query.year, type: query.type } },
    })
    .then(unwrapApiResponse);
  return response.summaries;
}

export function importFinancialSummaries(
  rows: FinancialSummaryImportInput["rows"],
): Promise<{ imported: number }> {
  return pantryApiClient
    .POST("/api/financials/summaries/import", { body: { rows } })
    .then(unwrapApiResponse);
}
