import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "vitest";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import { connectTestPersistence } from "./support/persistence.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { registerReportRoutes } from "@thecaringplace/open-pantry-portal-api/reports/routes.js";

describe("configured reports", () => {
  let app: PantryFastifyInstance;
  const database = new PGlite();
  let settings: Persistence["settingsRepository"];
  let closePersistence: (() => Promise<void>) | undefined;
  let role = "reporter";

  beforeAll(async () => {
    const { persistence, close } = await connectTestPersistence(database);
    closePersistence = close;
    await persistence.migrate();
    settings = persistence.settingsRepository;
  });

  afterAll(async () => {
    await closePersistence?.();
    await database.close();
  });

  beforeEach(async () => {
    await database.exec('truncate "applicationSettings"');
    await settings.writeFinancialCategories({
      categories: [
        {
          type: "income",
          category: "church_contributions",
          active: true,
          names: [{ name: "St. Peter's Church", active: true }],
        },
        {
          type: "expense",
          category: "food",
          active: true,
          names: [{ name: "Produce", active: true }],
        },
      ],
    });
    await settings.writeRoleAccess({
      roles: [
        { id: "reporter", label: "Reporter", permissions: ["viewReports"] },
        { id: "settings-manager", label: "Settings manager", permissions: ["manageSettings"] },
        {
          id: "report-admin",
          label: "Report administrator",
          permissions: ["viewReports", "manageSettings"],
        },
        {
          id: "financial-manager",
          label: "Financial manager",
          permissions: ["manageFinancials"],
        },
      ],
    });
    role = "reporter";
    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "user-1", name: "Test User", email: "test@example.test" },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const summaries: {
      year: number;
      month: number;
      type: "income" | "expense";
      category: string;
      name: string;
      value: number;
    }[] = [];
    const fakePersistence = {
      userRepository: {
        getAccount: async () => ({
          role,
          colorMode: "system",
          emailVerified: true,
          status: "active",
        }),
      },
      facilityRepository: {
        listActive: async () => [{ id: "facility-1", name: "Main pantry" }],
      },
      executeReportQueries: async (
        queries: { id: string; sql: string }[],
        filters: { from: string; to: string; facilityId?: string },
      ) =>
        Object.fromEntries(
          queries.map(({ id }) => [
            id,
            id === "main"
              ? [
                  {
                    from_date: filters.from,
                    to_date: filters.to,
                    facility_id: filters.facilityId,
                  },
                ]
              : [{ selected_from: filters.from }],
          ]),
        ),
      financialSummaryRepository: {
        read: async (filters: { year: number; type: "income" | "expense" }) =>
          summaries
            .filter((row) => row.year === filters.year && row.type === filters.type)
            .map((row) => ({ ...row, month: String(row.month).padStart(2, "0") })),
        import: async (
          rows: {
            year: number;
            month: string;
            type: "income" | "expense";
            category: string;
            name: string;
            value: number;
          }[],
        ) => {
          for (const row of rows) {
            const existing = summaries.find(
              (summary) =>
                summary.year === row.year &&
                summary.month === Number(row.month) &&
                summary.type === row.type &&
                summary.category === row.category &&
                summary.name === row.name,
            );
            if (existing) {
              existing.value = row.value;
            } else {
              summaries.push({ ...row, month: Number(row.month) });
            }
          }
        },
        readActuals: async (startKey: number, endKey: number) => {
          const actuals = new Map<
            string,
            { type: "income" | "expense"; category: string; name: string; actual: number }
          >();
          for (const row of summaries) {
            if (row.year * 12 + row.month < startKey || row.year * 12 + row.month > endKey) {
              continue;
            }
            const key = `${row.type}\u0000${row.category}\u0000${row.name}`;
            const existing = actuals.get(key);
            if (existing) {
              existing.actual += row.value;
            } else {
              actuals.set(key, { ...row, actual: row.value });
            }
          }
          return [...actuals.values()];
        },
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const persistence = fakePersistence as unknown as Persistence;

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerReportRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("lists report metadata without exposing SQL to users with Service Reports access", async () => {
    role = "reporter";
    const response = await app.inject("/reports");

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().facilities[0].id, "facility-1");
    assert.ok(
      response
        .json()
        .reports.every(
          (report: { queries?: unknown; sql?: string }) =>
            !("queries" in report) && !("sql" in report),
        ),
    );
  });

  it("presents the financial dashboard flow without a net total for an open period", async () => {
    const response = await app.inject("/reports");
    const report = response
      .json()
      .reports.find((item: { id: string }) => item.id === "financial-performance");

    assert.ok(report);
    assert.equal(report.title, "Financial report");
    assert.deepEqual(
      report.sections
        .filter((section: { type: string }) => section.type === "heading")
        .map((section: { title: string }) => section.title),
      ["Overview", "Income", "Expenses", "Summary"],
    );
    assert.deepEqual(
      report.sections
        .filter((section: { type: string }) => section.type === "metric")
        .map((section: { label: string }) => section.label),
      ["Total income", "Total expenses"],
    );
    const timeCharts = report.sections.filter(
      (section: { type: string; labelField?: string }) =>
        section.type === "chart" && section.labelField === "period",
    );
    assert.deepEqual(
      timeCharts.map((section: { title: string }) => section.title),
      [
        "Monthly income vs. expenses",
        "Monthly income composition",
        "Top income sources by month",
        "Monthly expense composition",
        "Top expense sources by month",
      ],
    );
    assert.equal(
      report.sections.find(
        (section: { title?: string }) => section.title === "Monthly income vs. expenses",
      )?.filter?.equals,
      "month",
    );
    assert.doesNotMatch(JSON.stringify(report.sections), /net|margin/i);
    assert.match(report.description, /incomplete year is labeled year-to-date/i);
  });

  it("provides a separate annual financial report with year-level trends", async () => {
    const response = await app.inject("/reports");
    const report = response
      .json()
      .reports.find((item: { id: string }) => item.id === "annual-financial-performance");

    assert.ok(report);
    assert.equal(report.title, "Annual financial report");
    const timeCharts = report.sections.filter(
      (section: { type: string; labelField?: string }) =>
        section.type === "chart" && section.labelField === "period",
    );
    assert.deepEqual(
      timeCharts.map((section: { title: string }) => section.title),
      [
        "Annual income vs. expenses",
        "Income composition by year",
        "Top income sources by year",
        "Expense composition by year",
        "Top expense sources by year",
      ],
    );
    assert.equal(
      report.sections.find(
        (section: { title?: string }) => section.title === "Annual income vs. expenses",
      )?.filter?.equals,
      "year",
    );
    assert.doesNotMatch(JSON.stringify(report.sections), /net|margin/i);
  });

  it("requires Service Reports access for daily activity", async () => {
    role = "settings-manager";
    const response = await app.inject("/reports/daily-activity?from=2026-01-01&to=2026-01-30");

    assert.equal(response.statusCode, 403);
  });

  it("executes only the selected report with bound filters in a read-only transaction", async () => {
    await settings.writeReports({
      format: "open-pantry-reports",
      version: 1,
      reports: [
        {
          id: "sample",
          title: "Sample report",
          description: "A test report.",
          queries: [
            {
              id: "main",
              sql: "SELECT $1::text AS from_date, $2::text AS to_date, $3::text AS facility_id",
            },
            { id: "stats", sql: "SELECT $1::text AS selected_from" },
          ],
          sections: [
            {
              type: "table",
              query: "main",
              caption: "Selected dates",
              columns: [{ key: "from_date", label: "From", format: "text" }],
              limit: 500,
            },
            {
              type: "metric",
              query: "stats",
              label: "Selected start",
              valueField: "selected_from",
              format: "number",
            },
          ],
        },
        {
          id: "not-selected",
          title: "Not selected",
          description: "This should not execute.",
          queries: [{ id: "main", sql: "SELECT 2" }],
          sections: [
            {
              type: "metric",
              query: "main",
              label: "Value",
              valueField: "value",
              format: "number",
            },
          ],
        },
      ],
    });

    const response = await app.inject(
      "/reports/sample?from=2026-01-01&to=2026-01-31&facilityId=facility-1",
    );

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().datasets, {
      main: [{ from_date: "2026-01-01", to_date: "2026-01-31", facility_id: "facility-1" }],
      stats: [{ selected_from: "2026-01-01" }],
    });
  });

  it("requires both Service Reports and Settings access to export or import definitions", async () => {
    role = "reporter";
    assert.equal((await app.inject("/reports/settings")).statusCode, 403);
    role = "settings-manager";
    assert.equal((await app.inject("/reports/settings")).statusCode, 403);

    role = "report-admin";
    const exported = await app.inject("/reports/settings");
    assert.equal(exported.statusCode, 200);
    assert.ok(exported.json().reports.length > 0);

    const imported = {
      format: "open-pantry-reports",
      version: 1,
      reports: [],
    };
    const response = await app.inject({
      method: "PUT",
      url: "/reports/settings",
      payload: imported,
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), imported);
    assert.deepEqual(await settings.readReports(), imported);
  });

  it("requires Financials access to read budgets and manage budgets and summary imports", async () => {
    role = "reporter";
    assert.equal((await app.inject("/finance/budgets")).statusCode, 403);
    assert.equal(
      (await app.inject({ method: "DELETE", url: "/finance/budgets/2025" })).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/finance/budgets",
          payload: { year: 2026, items: [] },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/finance/summaries/import",
          payload: {
            rows: [
              {
                year: 2026,
                month: "01",
                type: "income",
                category: "gifts",
                name: "Church",
                value: 300,
              },
            ],
          },
        })
      ).statusCode,
      403,
    );

    role = "report-admin";
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/finance/budgets",
          payload: { year: 2026, items: [] },
        })
      ).statusCode,
      403,
    );

    role = "financial-manager";
    const categories = await app.inject("/finance/categories");
    assert.equal(categories.statusCode, 200);
    assert.equal(categories.json().categories[0].category, "church_contributions");

    const currentYear = new Date().getUTCFullYear();
    const budget = {
      year: currentYear,
      items: [
        {
          type: "income",
          category: "church_contributions",
          name: "St. Peter's Church",
          value: 5000.75,
        },
      ],
    };
    const saved = await app.inject({
      method: "PUT",
      url: "/finance/budgets",
      payload: budget,
    });
    assert.equal(saved.statusCode, 200);
    assert.deepEqual(await settings.readFinancialBudgets(), {
      currentYear,
      fiscalYearStartMonth: 1,
      budgets: [budget],
    });

    const overview = await app.inject("/finance/overview");
    assert.equal(overview.statusCode, 200);
    const overviewItem = overview
      .json()
      .items.find(
        (item: { category: string; name: string }) =>
          item.category === "church_contributions" && item.name === "St. Peter's Church",
      );
    assert.deepEqual(overviewItem, {
      type: "income",
      category: "church_contributions",
      name: "St. Peter's Church",
      budget: 5000.75,
      actual: 0,
    });

    const previousBudget = {
      year: 2025,
      items: [{ type: "expense", category: "food", name: "Produce", value: 1000 }],
    };
    const savedPrevious = await app.inject({
      method: "PUT",
      url: "/finance/budgets",
      payload: previousBudget,
    });
    assert.equal(savedPrevious.statusCode, 200);
    assert.deepEqual(await settings.readFinancialBudgets(), {
      currentYear,
      fiscalYearStartMonth: 1,
      budgets: [previousBudget, budget],
    });

    const selected = await app.inject("/finance/summaries?year=2025&type=expense");
    assert.equal(selected.statusCode, 200);
    assert.deepEqual(selected.json(), { summaries: [] });
    assert.deepEqual(selected.json(), { summaries: [] });

    const imported = await app.inject({
      method: "POST",
      url: "/finance/summaries/import",
      payload: {
        rows: [
          {
            year: currentYear,
            month: "01",
            type: "income",
            category: "church_contributions",
            name: "St. Peter's Church",
            value: 300.45,
          },
        ],
      },
    });
    assert.equal(imported.statusCode, 200);
    assert.equal(imported.json().imported, 1);
    const importedSummaries = await app.inject(
      `/finance/summaries?year=${currentYear}&type=income`,
    );
    assert.deepEqual(importedSummaries.json().summaries, [
      {
        year: currentYear,
        month: "01",
        type: "income",
        category: "church_contributions",
        name: "St. Peter's Church",
        value: 300.45,
      },
    ]);

    const annualImport = await app.inject({
      method: "POST",
      url: "/finance/summaries/import",
      payload: {
        rows: [
          {
            year: 2024,
            month: "00",
            type: "income",
            category: "church_contributions",
            name: "St. Peter's Church",
            value: 5000,
          },
        ],
      },
    });
    assert.equal(annualImport.statusCode, 200);
    const annualSummaries = await app.inject("/finance/summaries?year=2024&type=income");
    assert.deepEqual(annualSummaries.json().summaries, [
      {
        year: 2024,
        month: "00",
        type: "income",
        category: "church_contributions",
        name: "St. Peter's Church",
        value: 5000,
      },
    ]);

    const invalid = await app.inject({
      method: "POST",
      url: "/finance/summaries/import",
      payload: {
        rows: [
          {
            year: currentYear,
            month: "01",
            type: "income",
            category: "unknown",
            name: "Missing",
            value: 300,
          },
        ],
      },
    });
    assert.equal(invalid.statusCode, 400);

    const historicalImported = await app.inject({
      method: "POST",
      url: "/finance/summaries/import",
      payload: {
        rows: [
          {
            year: 2025,
            month: "01",
            type: "expense",
            category: "food",
            name: "Produce",
            value: 200,
          },
        ],
      },
    });
    assert.equal(historicalImported.statusCode, 200);

    const currentBudgetDelete = await app.inject({
      method: "DELETE",
      url: "/finance/budgets/2026",
    });
    assert.equal(currentBudgetDelete.statusCode, 409);
    assert.equal(
      (
        await app.inject({
          method: "DELETE",
          url: "/finance/budgets/2030",
        })
      ).statusCode,
      404,
    );

    const historicalBudgetDelete = await app.inject({
      method: "DELETE",
      url: "/finance/budgets/2025",
    });
    assert.equal(historicalBudgetDelete.statusCode, 200);
    assert.deepEqual(historicalBudgetDelete.json(), {
      currentYear: new Date().getFullYear(),
      fiscalYearStartMonth: 1,
      budgets: [budget],
    });

    const summariesAfterBudgetDelete = await app.inject(
      "/finance/summaries?year=2025&type=expense",
    );
    assert.equal(summariesAfterBudgetDelete.statusCode, 200);
  });
});
