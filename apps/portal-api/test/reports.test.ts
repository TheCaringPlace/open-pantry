import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { registerReportRoutes } from "@thecaringplace/open-pantry-portal-api/reports/routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";

describe("configured reports", () => {
  let app: PantryFastifyInstance;
  let directory: string;
  let settings: SettingsStore;
  let role = "reporter";
  const statements: Array<{ text: string; values?: unknown[] }> = [];

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "pantry-reports-test-"));
    settings = new SettingsStore(directory);
    await settings.initialize();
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
    statements.length = 0;

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: "user-1", name: "Test User", email: "test@example.test" },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const fakePool = {
      query: async (text: string, values?: unknown[]) => {
        if (text.includes("SELECT role") && text.includes('FROM "user"')) {
          return { rows: [{ role }] };
        }
        if (text.includes('from "financialSummaries"')) {
          statements.push({ text, ...(values === undefined ? {} : { values }) });
        }
        return { rows: [] };
      },
      connect: async () => ({
        query: async (text: string, values?: unknown[]) => {
          statements.push({ text, ...(values === undefined ? {} : { values }) });
          if (text.startsWith("SELECT $1::text AS from_date")) {
            return {
              rows: [
                {
                  from_date: values?.[0],
                  to_date: values?.[1],
                  facility_id: values?.[2],
                },
              ],
            };
          }
          if (text === "SELECT $1::text AS selected_from") {
            return { rows: [{ selected_from: values?.[0] }] };
          }
          return { rows: [] };
        },
        release: () => undefined,
      }),
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const pool = fakePool as unknown as Persistence["pool"];
    const facilities = {
      select: () => facilities,
      where: () => facilities,
      orderBy: () => facilities,
      execute: async () => [{ id: "facility-1", name: "Main pantry" }],
    };
    const fakeDb = {
      selectFrom: () => facilities,
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const persistence = { db: fakeDb, pool } as unknown as Persistence;

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerReportRoutes(app, auth, persistence, settings);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    settings.close();
    await rm(directory, { recursive: true, force: true });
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
    assert.deepEqual(
      statements.map(({ text }) => text),
      [
        "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
        "SET LOCAL statement_timeout = '10s'",
        "SELECT $1::text AS from_date, $2::text AS to_date, $3::text AS facility_id",
        "SELECT $1::text AS selected_from",
        "COMMIT",
      ],
    );
    assert.deepEqual(statements[2]?.values, ["2026-01-01", "2026-01-31", "facility-1"]);
    assert.deepEqual(statements[3]?.values, ["2026-01-01", "2026-01-31", "facility-1"]);
  });

  it("requires both Service Reports and Settings access to export or import definitions", async () => {
    role = "reporter";
    assert.equal((await app.inject("/reports/configuration")).statusCode, 403);
    role = "settings-manager";
    assert.equal((await app.inject("/reports/configuration")).statusCode, 403);

    role = "report-admin";
    const exported = await app.inject("/reports/configuration");
    assert.equal(exported.statusCode, 200);
    assert.ok(exported.json().reports.length > 0);

    const imported = {
      format: "open-pantry-reports",
      version: 1,
      reports: [],
    };
    const response = await app.inject({
      method: "PUT",
      url: "/reports/configuration",
      payload: imported,
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), imported);
    assert.deepEqual(await settings.readReports(), imported);
  });

  it("requires Financials access to read budgets and manage budgets and summary imports", async () => {
    role = "reporter";
    assert.equal((await app.inject("/financials/budgets")).statusCode, 403);
    assert.equal(
      (await app.inject({ method: "DELETE", url: "/financials/budgets/2025" })).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "PUT",
          url: "/financials/budgets",
          payload: { year: 2026, items: [] },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/financials/summaries/import",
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
          url: "/financials/budgets",
          payload: { year: 2026, items: [] },
        })
      ).statusCode,
      403,
    );

    role = "financial-manager";
    const categories = await app.inject("/financials/categories");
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
      url: "/financials/budgets",
      payload: budget,
    });
    assert.equal(saved.statusCode, 200);
    assert.deepEqual(await settings.readFinancialBudgets(), {
      currentYear,
      fiscalYearStartMonth: 1,
      budgets: [budget],
    });

    const overview = await app.inject("/financials/overview");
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
      url: "/financials/budgets",
      payload: previousBudget,
    });
    assert.equal(savedPrevious.statusCode, 200);
    assert.deepEqual(await settings.readFinancialBudgets(), {
      currentYear,
      fiscalYearStartMonth: 1,
      budgets: [previousBudget, budget],
    });

    const selected = await app.inject("/financials/summaries?year=2025&type=expense");
    assert.equal(selected.statusCode, 200);
    assert.deepEqual(selected.json(), { summaries: [] });
    assert.deepEqual(
      statements.find(
        ({ text }) =>
          text.includes('from "financialSummaries"') &&
          text.includes("where year = $1 and type = $2"),
      )?.values,
      [2025, "expense"],
    );

    const imported = await app.inject({
      method: "POST",
      url: "/financials/summaries/import",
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
    assert.ok(
      statements.some(
        ({ text, values }) =>
          text.includes("on conflict (year, month, type, category, name)") &&
          values?.[5] === 300.45,
      ),
    );
    const importMatch = statements.find(
      ({ text }) =>
        text.includes('from "financialSummaries"') && text.includes("regexp_replace(category"),
    );
    assert.ok(importMatch);
    assert.match(importMatch.text, /regexp_replace\(name/);
    assert.doesNotMatch(importMatch.text, /lower\(/i);

    const annualImport = await app.inject({
      method: "POST",
      url: "/financials/summaries/import",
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
    assert.ok(
      statements.some(
        ({ text, values }) =>
          text.startsWith('insert into "financialSummaries"') && values?.[1] === 0,
      ),
    );

    const invalid = await app.inject({
      method: "POST",
      url: "/financials/summaries/import",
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
      url: "/financials/summaries/import",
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
      url: "/financials/budgets/2026",
    });
    assert.equal(currentBudgetDelete.statusCode, 409);
    assert.equal(
      (
        await app.inject({
          method: "DELETE",
          url: "/financials/budgets/2030",
        })
      ).statusCode,
      404,
    );

    const historicalBudgetDelete = await app.inject({
      method: "DELETE",
      url: "/financials/budgets/2025",
    });
    assert.equal(historicalBudgetDelete.statusCode, 200);
    assert.deepEqual(historicalBudgetDelete.json(), {
      currentYear: new Date().getFullYear(),
      fiscalYearStartMonth: 1,
      budgets: [budget],
    });
    assert.equal(
      statements.some(({ text }) => text.startsWith("DELETE")),
      false,
    );

    const summariesAfterBudgetDelete = await app.inject(
      "/financials/summaries?year=2025&type=expense",
    );
    assert.equal(summariesAfterBudgetDelete.statusCode, 200);
  });
});
