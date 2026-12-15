import {
  dailyActivityQuerySchema,
  dailyActivityResponseSchema,
  publicReportDefinitionSchema,
  reportIdSchema,
  reportQuerySchema,
  reportResultSchema,
  problemDetailsSchema,
  reportsCatalogSchema,
  reportsConfigurationSchema,
  financialBudgetSchema,
  financialBudgetYearParamsSchema,
  financialBudgetsSchema,
  financialBudgetsCurrentYearSchema,
  financialCategoriesSchema,
  financialFiscalYearStartMonthSchema,
  financialOverviewSchema,
  financialSummaryQuerySchema,
  financialSummariesResponseSchema,
  financialSummaryImportResponseSchema,
  financialSummaryImportRequestSchema,
  type FinancialBudgets,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { z } from "zod";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import { accessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";

export function registerReportRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorizeReports = accessPreHandler(auth, persistence, settings, "viewReports");
  const authorizeFinancials = accessPreHandler(auth, persistence, settings, "manageFinancials");
  const authorizeSettings = accessPreHandler(auth, persistence, settings, "manageSettings");
  const authorizeReportManagement = async (
    request: Parameters<typeof authorizeReports>[0],
    reply: Parameters<typeof authorizeReports>[1],
  ) => {
    await authorizeReports(request, reply);
    if (!reply.sent) {
      await authorizeSettings(request, reply);
    }
  };

  app.get(
    "/reports/daily-activity",
    {
      schema: {
        tags: ["reports"],
        summary: "Read daily service activity for a date range of up to 30 days",
        querystring: dailyActivityQuerySchema,
        response: { 200: dailyActivityResponseSchema },
      },
      preHandler: authorizeReports,
    },
    async (request) => buildDailyActivity(persistence, request.query),
  );

  app.get(
    "/reports",
    {
      schema: {
        tags: ["reports"],
        summary: "List configured service reports",
        response: { 200: reportsCatalogSchema },
      },
      preHandler: authorizeReports,
    },
    async () => {
      const configuration = await settings.readReports();
      const facilities = await persistence.facilityRepository.listActive();
      return reportsCatalogSchema.parse({
        reports: configuration.reports.map(({ queries: _queries, ...report }) => report),
        facilities,
      });
    },
  );

  app.get(
    "/reports/configuration",
    {
      schema: {
        tags: ["reports"],
        summary: "Export configured service reports",
        response: { 200: reportsConfigurationSchema },
      },
      preHandler: authorizeReportManagement,
    },
    () => settings.readReports(),
  );

  app.put(
    "/reports/configuration",
    {
      schema: {
        tags: ["reports"],
        summary: "Import configured service reports",
        body: reportsConfigurationSchema,
        response: { 200: reportsConfigurationSchema },
      },
      preHandler: authorizeReportManagement,
    },
    async (request) => settings.writeReports(request.body),
  );

  app.get(
    "/financials/overview",
    {
      schema: {
        tags: ["financials"],
        summary: "Read current fiscal-year budget versus actuals",
        response: { 200: financialOverviewSchema },
      },
      preHandler: authorizeFinancials,
    },
    async () => buildFinancialOverview(persistence, await settings.readFinancialBudgets()),
  );

  app.get(
    "/financials/budgets",
    {
      schema: {
        tags: ["financials"],
        summary: "Read annual financial budgets",
        response: { 200: financialBudgetsSchema },
      },
      preHandler: authorizeFinancials,
    },
    () => settings.readFinancialBudgets(),
  );

  app.put(
    "/financials/budgets",
    {
      schema: {
        tags: ["financials"],
        summary: "Save an annual financial budget",
        body: financialBudgetSchema,
        response: { 200: financialBudgetsSchema },
      },
      preHandler: authorizeFinancials,
    },
    async (request, reply) => {
      const { categories } = await settings.readFinancialCategories();
      const definedNames = new Set(
        categories.flatMap(({ type, category, names }) =>
          names.map(({ name }) => `${type}\u0000${category}\u0000${name}`),
        ),
      );
      const invalid = request.body.items.find(
        ({ type, category, name }) => !definedNames.has(`${type}\u0000${category}\u0000${name}`),
      );
      if (invalid) {
        return sendProblem(
          reply,
          400,
          `No ${invalid.type} category/name definition matches “${invalid.category}” and “${invalid.name}”.`,
        );
      }
      return settings.upsertFinancialBudget(request.body);
    },
  );

  app.put(
    "/financials/budgets/current-year",
    {
      schema: {
        tags: ["financials"],
        summary: "Mark a saved annual budget as current",
        body: financialBudgetsCurrentYearSchema,
        response: { 200: financialBudgetsSchema },
      },
      preHandler: authorizeFinancials,
    },
    async (request, reply) => {
      const budgets = await settings.readFinancialBudgets();
      if (!budgets.budgets.some(({ year }) => year === request.body.year)) {
        return sendProblem(reply, 400, `No financial budget exists for ${request.body.year}.`);
      }
      return settings.setCurrentFinancialBudget(request.body.year);
    },
  );

  app.put(
    "/financials/fiscal-year-start-month",
    {
      schema: {
        tags: ["financials"],
        summary: "Set the month in which the fiscal year begins",
        body: financialFiscalYearStartMonthSchema,
        response: { 200: financialBudgetsSchema },
      },
      preHandler: authorizeFinancials,
    },
    (request) => settings.setFinancialFiscalYearStartMonth(request.body.startMonth),
  );

  app.delete(
    "/financials/budgets/:year",
    {
      schema: {
        tags: ["financials"],
        summary: "Delete a non-current annual financial budget",
        params: financialBudgetYearParamsSchema,
        response: {
          200: financialBudgetsSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorizeFinancials,
    },
    async (request, reply) => {
      const current = await settings.readFinancialBudgets();
      if (!current.budgets.some(({ year }) => year === request.params.year)) {
        return sendProblem(reply, 404, `No financial budget exists for ${request.params.year}.`);
      }
      if (request.params.year === current.currentYear) {
        return sendProblem(
          reply,
          409,
          "Mark another saved year as current before deleting this budget.",
        );
      }
      if (current.budgets.length <= 1) {
        return sendProblem(reply, 409, "At least one annual budget must be kept.");
      }
      const updated = await settings.deleteFinancialBudget(request.params.year);
      if (!updated) {
        return sendProblem(reply, 409, "The annual budget could not be deleted.");
      }
      return updated;
    },
  );

  app.get(
    "/financials/categories",
    {
      schema: {
        tags: ["financials"],
        summary: "Read financial categories and names",
        response: { 200: financialCategoriesSchema },
      },
      preHandler: authorizeFinancials,
    },
    () => settings.readFinancialCategories(),
  );

  app.put(
    "/financials/categories",
    {
      schema: {
        tags: ["financials"],
        summary: "Save financial categories and names",
        body: financialCategoriesSchema,
        response: { 200: financialCategoriesSchema },
      },
      preHandler: authorizeFinancials,
    },
    (request) => settings.writeFinancialCategories(request.body),
  );

  app.get(
    "/financials/summaries",
    {
      schema: {
        tags: ["financials"],
        summary: "List imported financial summaries for one year and type",
        querystring: financialSummaryQuerySchema,
        response: { 200: financialSummariesResponseSchema },
      },
      preHandler: authorizeFinancials,
    },
    async (request) => ({
      summaries: await persistence.financialSummaryRepository.read(request.query),
    }),
  );

  app.post(
    "/financials/summaries/import",
    {
      schema: {
        tags: ["financials"],
        summary: "Import financial summary rows",
        body: financialSummaryImportRequestSchema,
        response: { 200: financialSummaryImportResponseSchema },
      },
      preHandler: authorizeFinancials,
    },
    async (request, reply) => {
      const [{ categories }, budgets] = await Promise.all([
        settings.readFinancialCategories(),
        settings.readFinancialBudgets(),
      ]);
      const definitions = new Map(
        categories.map(({ type, category, active, names }) => [
          `${type}\u0000${category}`,
          {
            active,
            names: new Map(names.map(({ name, active: nameActive }) => [name, nameActive])),
          },
        ]),
      );
      const invalid = request.body.rows.find(({ year, category, name, type }) => {
        const definition = definitions.get(`${type}\u0000${category}`);
        const nameActive = definition?.names.get(name);
        return (
          !definition ||
          nameActive === undefined ||
          (year === budgets.currentYear && (!definition.active || !nameActive))
        );
      });
      if (invalid) {
        const definition = definitions.get(`${invalid.type}\u0000${invalid.category}`);
        const nameActive = definition?.names.get(invalid.name);
        return sendProblem(
          reply,
          400,
          !definition || nameActive === undefined
            ? `No ${invalid.type} category/name definition matches “${invalid.category}” and “${invalid.name}”.`
            : `The ${invalid.type} category/name “${invalid.category}” and “${invalid.name}” is inactive in the current budget year.`,
        );
      }

      await persistence.financialSummaryRepository.import(request.body.rows);
      return { imported: request.body.rows.length };
    },
  );

  app.get(
    "/reports/:reportId",
    {
      schema: {
        tags: ["reports"],
        summary: "Run one configured service report",
        params: z.object({ reportId: reportIdSchema }),
        querystring: reportQuerySchema,
        response: { 200: reportResultSchema, 404: problemDetailsSchema },
      },
      preHandler: authorizeReports,
    },
    async (request, reply) => {
      const configuration = await settings.readReports();
      const definition = configuration.reports.find(({ id }) => id === request.params.reportId);
      if (!definition) {
        return sendProblem(reply, 404, "The requested report does not exist.");
      }
      const datasets = await persistence.executeReportQueries(definition.queries, request.query);
      const { queries: _queries, ...report } = definition;
      return reportResultSchema.parse({
        report: publicReportDefinitionSchema.parse(report),
        filters: request.query,
        generatedAt: new Date().toISOString(),
        datasets,
      });
    },
  );
}

async function buildFinancialOverview(persistence: Persistence, budgets: FinancialBudgets) {
  const budget = budgets.budgets.find(({ year }) => year === budgets.currentYear);
  if (!budget) {
    throw new Error("The current financial budget is not available.");
  }
  const today = new Date();
  const todayYear = today.getUTCFullYear();
  const todayMonth = today.getUTCMonth() + 1;
  const startYear = budgets.fiscalYearStartMonth === 1 ? budget.year : budget.year - 1;
  const startKey = startYear * 12 + budgets.fiscalYearStartMonth;
  const endMonth = budgets.fiscalYearStartMonth === 1 ? 12 : budgets.fiscalYearStartMonth - 1;
  const endKey = budget.year * 12 + endMonth;
  const todayKey = todayYear * 12 + todayMonth;
  const asOfKey = Math.min(todayKey, endKey);
  const actualRows =
    asOfKey >= startKey
      ? await persistence.financialSummaryRepository.readActuals(startKey, asOfKey)
      : [];
  const combined = new Map<
    string,
    {
      type: "income" | "expense";
      category: string;
      name: string;
      budget: number;
      actual: number;
    }
  >();
  for (const item of budget.items) {
    combined.set(financialSummaryKey(item), {
      type: item.type,
      category: item.category,
      name: item.name,
      budget: item.value,
      actual: 0,
    });
  }
  for (const row of actualRows) {
    const key = financialSummaryKey(row);
    const existing = combined.get(key);
    if (existing) {
      existing.actual = row.actual;
    } else {
      combined.set(key, { ...row, budget: 0 });
    }
  }
  return financialOverviewSchema.parse({
    currentYear: budgets.currentYear,
    fiscalYearStartMonth: budgets.fiscalYearStartMonth,
    periodStart: formatYearMonth(startKey),
    periodEnd: formatYearMonth(endKey),
    asOf: formatYearMonth(asOfKey),
    items: [...combined.values()].toSorted(
      (left, right) =>
        left.type.localeCompare(right.type) ||
        left.category.localeCompare(right.category) ||
        left.name.localeCompare(right.name),
    ),
  });
}

function financialSummaryKey(row: { type: string; category: string; name: string }): string {
  return `${row.type}\u0000${row.category}\u0000${row.name}`;
}

function formatYearMonth(key: number): string {
  const year = Math.floor((key - 1) / 12);
  const month = key - year * 12;
  return `${year}-${String(month).padStart(2, "0")}`;
}

async function buildDailyActivity(
  persistence: Persistence,
  filters: ReturnType<typeof dailyActivityQuerySchema.parse>,
) {
  const previousFrom = daysBefore(filters.from, 30);
  const rows = await persistence.visitRepository.dailyActivity(
    filters.from,
    filters.to,
    previousFrom,
  );

  const currentClients = new Set<string>();
  const previousClients = new Set<string>();
  let currentVisits = 0;
  let previousVisits = 0;
  for (const row of rows) {
    if (row.localDate >= filters.from) {
      currentClients.add(row.clientId);
      currentVisits += 1;
    } else {
      previousClients.add(row.clientId);
      previousVisits += 1;
    }
  }

  const timeEntries = await persistence.timeEntryRepository.dailyActivity(filters.to, previousFrom);
  let currentVolunteerHours = 0;
  let previousVolunteerHours = 0;
  for (const entry of timeEntries) {
    const hours = entry.loggedTime;
    if (entry.localDate >= filters.from) {
      currentVolunteerHours += hours;
    } else {
      previousVolunteerHours += hours;
    }
  }

  return dailyActivityResponseSchema.parse({
    filters,
    totals: {
      clientsServed: currentClients.size,
      visits: currentVisits,
      volunteerHours: currentVolunteerHours,
    },
    previousTotals: {
      clientsServed: previousClients.size,
      visits: previousVisits,
      volunteerHours: previousVolunteerHours,
    },
  });
}

function daysBefore(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}
