import {
  dailyActivityQuerySchema,
  reportQuerySchema,
  type DailyActivityQuery,
  type DailyActivityResponse,
  type ReportQuery,
  type ReportResult,
  type ReportsCatalog,
  type ReportsConfiguration,
  type FinancialBudgets,
  type FinancialCategories,
  type FinancialOverview,
  type FinancialSummaryRow,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

let reportsCatalogRequest: Promise<ReportsCatalog> | null = null;
export type ReportsConfigurationInput = NonNullable<
  paths["/api/reports/configuration"]["put"]["requestBody"]
>["content"]["application/json"];
type FinancialBudgetInput = NonNullable<
  paths["/api/financials/budgets"]["put"]["requestBody"]
>["content"]["application/json"];
type CurrentFinancialBudgetInput = NonNullable<
  paths["/api/financials/budgets/current-year"]["put"]["requestBody"]
>["content"]["application/json"];
type FiscalYearStartMonthInput = NonNullable<
  paths["/api/financials/fiscal-year-start-month"]["put"]["requestBody"]
>["content"]["application/json"];
type FinancialCategoriesInput = NonNullable<
  paths["/api/financials/categories"]["put"]["requestBody"]
>["content"]["application/json"];
type FinancialSummaryImportInput = NonNullable<
  paths["/api/financials/summaries/import"]["post"]["requestBody"]
>["content"]["application/json"];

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
  const body: CurrentFinancialBudgetInput = { year };
  return pantryApiClient
    .PUT("/api/financials/budgets/current-year", { body })
    .then(unwrapApiResponse);
}

export function setFinancialFiscalYearStartMonth(startMonth: number): Promise<FinancialBudgets> {
  const body: FiscalYearStartMonthInput = { startMonth };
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

export async function getFinancialSummaries(query: {
  year: number;
  type: "income" | "expense";
}): Promise<FinancialSummaryRow[]> {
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
