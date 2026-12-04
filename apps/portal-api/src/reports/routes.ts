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
  financialSummaryRowsSchema,
  type FinancialBudgets,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { sql } from "kysely";
import type { Pool } from "pg";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import { accessPreHandler } from "../auth/routes.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";

type Database = Persistence["db"];

type DailyActivityRow = { clientId: string; localDate: string };
type DailyActivityTimeEntryRow = { loggedTime: number | string; localDate: string };

export function registerReportRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorizeReports = accessPreHandler(auth, persistence.pool, settings, "viewReports");
  const authorizeFinancials = accessPreHandler(
    auth,
    persistence.pool,
    settings,
    "manageFinancials",
  );
  const authorizeSettings = accessPreHandler(auth, persistence.pool, settings, "manageSettings");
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
    async (request) => buildDailyActivity(persistence.db, request.query),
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
      const facilities = await persistence.db
        .selectFrom("facilities")
        .select(["id", "name"])
        .where("active", "=", true)
        .orderBy("name")
        .execute();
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
    async () => buildFinancialOverview(persistence.pool, await settings.readFinancialBudgets()),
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
      summaries: await readFinancialSummaries(persistence.pool, request.query),
    }),
  );

  app.post(
    "/financials/summaries/import",
    {
      schema: {
        tags: ["financials"],
        summary: "Import financial summary rows",
        body: z.object({ rows: financialSummaryRowsSchema }).strict(),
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

      await importFinancialSummaries(persistence.pool, request.body.rows);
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
      const datasets = await executeReportQueries(
        persistence.pool,
        definition.queries,
        request.query,
      );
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

async function executeReportQueries(
  pool: Pool,
  queries: { id: string; sql: string }[],
  filters: ReturnType<typeof reportQuerySchema.parse>,
): Promise<Record<string, Record<string, unknown>[]>> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const datasets: Record<string, Record<string, unknown>[]> = {};
    for (const query of queries) {
      const result = await client.query(query.sql, [
        filters.from,
        filters.to,
        filters.facilityId ?? null,
      ]);
      datasets[query.id] = result.rows.filter(isReportRow);
    }
    await client.query("COMMIT");
    return datasets;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function readFinancialSummaries(
  pool: Pool,
  filters: ReturnType<typeof financialSummaryQuerySchema.parse>,
) {
  const result = await pool.query<{
    year: number;
    month: number;
    type: "income" | "expense";
    category: string;
    name: string;
    value: number | string;
  }>(
    `select year, month, type, category, name, value
     from "financialSummaries"
      where year = $1 and type = $2
      order by month desc, category, name`,
    [filters.year, filters.type],
  );
  return result.rows.map((row) => ({
    ...row,
    month: String(row.month).padStart(2, "0"),
    value: Number(row.value),
  }));
}

async function buildFinancialOverview(pool: Pool, budgets: FinancialBudgets) {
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
  const actualRows = asOfKey >= startKey ? await readFinancialActuals(pool, startKey, asOfKey) : [];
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

async function readFinancialActuals(
  pool: Pool,
  startKey: number,
  endKey: number,
): Promise<{ type: "income" | "expense"; category: string; name: string; actual: number }[]> {
  const result = await pool.query<{
    type: "income" | "expense";
    category: string;
    name: string;
    actual: number | string;
  }>(
    `select type, category, name, sum(value)::numeric as actual
       from "financialSummaries"
      where year * 12 + month >= $1 and year * 12 + month <= $2
      group by type, category, name`,
    [startKey, endKey],
  );
  return result.rows.map((row) => ({ ...row, actual: Number(row.actual) }));
}

function formatYearMonth(key: number): string {
  const year = Math.floor((key - 1) / 12);
  const month = key - year * 12;
  return `${year}-${String(month).padStart(2, "0")}`;
}

async function importFinancialSummaries(
  pool: Pool,
  rows: ReturnType<typeof financialSummaryRowsSchema.parse>,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const row of rows) {
      const month = Number(row.month);
      const existing = await client.query<{ category: string; name: string }>(
        `select category, name
           from "financialSummaries"
          where year = $1 and month = $2 and type = $3
            and regexp_replace(category, '[^[:alnum:]]', '', 'g') = regexp_replace($4, '[^[:alnum:]]', '', 'g')
            and regexp_replace(name, '[^[:alnum:]]', '', 'g') = regexp_replace($5, '[^[:alnum:]]', '', 'g')
          order by (category = $4 and name = $5) desc
          limit 1`,
        [row.year, month, row.type, row.category, row.name],
      );
      const matched = existing.rows[0];
      if (matched) {
        await client.query(
          `update "financialSummaries"
              set value = $6
            where year = $1 and month = $2 and type = $3 and category = $4 and name = $5`,
          [row.year, month, row.type, matched.category, matched.name, row.value],
        );
      } else {
        await client.query(
          `insert into "financialSummaries" (year, month, type, category, name, value)
           values ($1, $2, $3, $4, $5, $6)
           on conflict (year, month, type, category, name)
           do update set type = excluded.type, value = excluded.value`,
          [row.year, month, row.type, row.category, row.name, row.value],
        );
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function isReportRow(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function buildDailyActivity(
  db: Database,
  filters: ReturnType<typeof dailyActivityQuerySchema.parse>,
) {
  const localDate = sql<string>`to_char(${sql.ref("v.occurredAt")} at time zone coalesce(${sql.ref("facility.timezone")}, 'America/New_York'), 'YYYY-MM-DD')`;
  const previousFrom = daysBefore(filters.from, 30);
  const rows = (await db
    .selectFrom("visits as v")
    .innerJoin("people as client", "client.id", "v.clientId")
    .where(sql<boolean>`client.roles @> ARRAY['client']::text[]`)
    .leftJoin("facilities as facility", "facility.id", "client.facilityId")
    .select("client.id as clientId")
    .select(localDate.as("localDate"))
    .where("v.status", "=", "completed")
    .where(sql<boolean>`${localDate} >= ${previousFrom}`)
    .where(sql<boolean>`${localDate} <= ${filters.to}`)
    .execute()) as DailyActivityRow[];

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

  const timeLocalDate = sql<string>`to_char(${sql.ref("entry.clockedInAt")} at time zone ${sql.ref("facility.timezone")}, 'YYYY-MM-DD')`;
  const timeEntries = (await db
    .selectFrom("timeEntries as entry")
    .innerJoin("facilities as facility", "facility.id", "entry.facilityId")
    .select("entry.loggedTime")
    .select(timeLocalDate.as("localDate"))
    .where("entry.clockedOutAt", "is not", null)
    .where(sql<boolean>`${timeLocalDate} >= ${previousFrom}`)
    .where(sql<boolean>`${timeLocalDate} <= ${filters.to}`)
    .execute()) as DailyActivityTimeEntryRow[];
  let currentVolunteerHours = 0;
  let previousVolunteerHours = 0;
  for (const entry of timeEntries) {
    const hours = Number(entry.loggedTime) || 0;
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
