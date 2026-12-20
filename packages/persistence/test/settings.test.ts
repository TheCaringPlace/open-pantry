import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  defaultBranding,
  defaultIncomeBandSettings,
  defaultRoleAccessSettings,
  incomeBandSettingsSchema,
  financialBudgetYearForDate,
  reportsConfigurationSchema,
  resolveForms,
  systemConfigurationSchema,
  type IncomeBandSettings,
  type RoleAccessSettings,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "../src/index.js";
import { connectTestDatabase } from "./support/database.js";

describe("Settings repository", () => {
  const database = new PGlite();
  let settings: Persistence["settingsRepository"];
  let close: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    const connection = await connectTestDatabase(database);
    close = connection.close;
    await connection.persistence.migrate();
    settings = connection.persistence.settingsRepository;
  });

  afterAll(async () => close?.());

  beforeEach(async () => {
    await database.exec('truncate "applicationSettings"');
  });

  it("returns default branding and persists branding updates", async () => {
    assert.deepEqual(await settings.readBranding(), defaultBranding);

    const updated = { ...defaultBranding, pantryName: "Neighborhood Pantry" };
    assert.deepEqual(await settings.writeBranding(updated), updated);
    assert.deepEqual(await settings.readBranding(), updated);
  });

  it("imports legacy settings once, preserves database values, and retries after invalid input", async ({
    onTestFinished,
  }) => {
    const directory = await mkdtemp(join(tmpdir(), "pantry-settings-"));
    onTestFinished(() => rm(directory, { recursive: true, force: true }));
    const options = { allowMissingDirectory: false };
    const branding = { ...defaultBranding, pantryName: "Saved in PostgreSQL" };
    const forms = { forms: [] };
    const formsFile = join(directory, "forms.json");
    await settings.writeBranding(branding);
    await writeFile(join(directory, "branding.json"), JSON.stringify(defaultBranding));
    await writeFile(formsFile, JSON.stringify(forms));
    await writeFile(join(directory, "attachments.json"), "not JSON");

    await assert.rejects(() => settings.importLegacyFiles(directory, options), /attachments\.json/);
    const rows = await database.query('select key from "applicationSettings"');
    assert.deepEqual(rows.rows, [{ key: "branding" }]);

    await rm(join(directory, "attachments.json"));
    assert.deepEqual(await settings.importLegacyFiles(directory, options), ["forms"]);
    assert.deepEqual(await settings.readForms(), forms);
    assert.deepEqual(await settings.readBranding(), branding);

    await writeFile(formsFile, "not JSON");
    assert.equal(await settings.importLegacyFiles(directory, options), null);
  });

  it("does not expose mutable defaults to callers", async () => {
    const branding = await settings.readBranding();
    branding.pantryName = "Unsaved Mutation";

    assert.deepEqual(await settings.readBranding(), defaultBranding);
  });

  it("exports and imports a complete versioned system configuration", async () => {
    const configuration = await settings.readConfiguration();
    assert.equal(configuration.format, "open-pantry-configuration");
    assert.equal(configuration.version, 1);
    const financialCategories = {
      categories: [
        {
          type: "income" as const,
          category: "donations",
          active: true,
          names: [{ name: "Community", active: true }],
        },
      ],
    };
    const financialBudgets = {
      currentYear: 2026,
      fiscalYearStartMonth: 1,
      budgets: [
        {
          year: 2025,
          items: [
            { type: "income" as const, category: "donations", name: "Community", value: 500 },
          ],
        },
        {
          year: 2026,
          items: [
            { type: "income" as const, category: "donations", name: "Community", value: 600 },
          ],
        },
      ],
    };

    const updated = await settings.writeConfiguration({
      ...configuration,
      branding: { ...configuration.branding, pantryName: "Imported Pantry" },
      financialCategories,
      financialBudgets,
    });

    assert.equal(updated.branding.pantryName, "Imported Pantry");
    assert.deepEqual(updated.financialCategories, financialCategories);
    assert.deepEqual(updated.financialBudgets, financialBudgets);
    assert.deepEqual(await settings.readFinancialCategories(), financialCategories);
    assert.deepEqual(await settings.readFinancialBudgets(), financialBudgets);
    assert.deepEqual(await settings.readConfiguration(), updated);
  });

  it("requires all canonical version 1 financial fields", async () => {
    const configuration = await settings.readConfiguration();
    const { financialBudgets: _financialBudgets, ...incomplete } = configuration;
    assert.equal(systemConfigurationSchema.safeParse(incomplete).success, false);
    assert.equal(
      systemConfigurationSchema.safeParse({ ...configuration, version: 2 }).success,
      false,
    );
  });

  it("validates semantic form settings before changing any imported settings", async () => {
    const configuration = await settings.readConfiguration();
    await assert.rejects(() =>
      settings.writeConfiguration({
        ...configuration,
        branding: { ...configuration.branding, pantryName: "Should not be saved" },
        forms: {
          forms: [
            {
              entityType: "time_entry",
              overrides: [],
              customFields: [{ key: "note", label: "Note", fieldType: "text", options: [] }],
            },
          ],
        },
      }),
    );
    assert.deepEqual(await settings.readBranding(), defaultBranding);
  });

  it("persists income bands after validating the contract", async () => {
    const bands: IncomeBandSettings = {
      ...defaultIncomeBandSettings,
      currency: "CAD",
      maxHouseholdSize: 3,
      bands: [
        {
          id: "support",
          label: "Support",
          annualIncomeLimits: [10_000, 20_000, 30_000],
        },
      ],
    };

    assert.deepEqual(await settings.writeIncomeBands(bands), bands);
    assert.deepEqual(await settings.readIncomeBands(), bands);
    assert.deepEqual(incomeBandSettingsSchema.parse(await settings.readIncomeBands()), bands);
  });

  it("loads and persists validated report definitions", async () => {
    const defaults = await settings.readReports();
    assert.equal(defaults.format, "open-pantry-reports");
    assert.equal(defaults.version, 1);
    assert.deepEqual(
      defaults.reports.map(({ id }) => id),
      [
        "service-summary",
        "services",
        "order-activity",
        "products-ordered",
        "visit-household",
        "volunteer-operations",
        "client-profile",
        "financial-performance",
        "annual-financial-performance",
      ],
    );

    const updated = { ...defaults, reports: defaults.reports.slice(0, 1) };
    assert.deepEqual(await settings.writeReports(updated), updated);
    assert.deepEqual(await settings.readReports(), updated);
    assert.deepEqual(reportsConfigurationSchema.parse(await settings.readReports()), updated);
    assert.throws(() => reportsConfigurationSchema.parse({ ...updated, version: 2 }));
  });

  it("loads, persists, and validates budgets for multiple years", async () => {
    const defaults = await settings.readFinancialBudgets();
    assert.deepEqual(defaults, {
      currentYear: new Date().getFullYear(),
      fiscalYearStartMonth: 1,
      budgets: [{ year: new Date().getFullYear(), items: [] }],
    });

    const budget = {
      year: defaults.currentYear,
      items: [
        {
          type: "income" as const,
          category: "church_contributions",
          name: "St. Peter's Church",
          value: 5000,
        },
      ],
    };
    const saved = await settings.upsertFinancialBudget(budget);
    assert.deepEqual(saved.budgets.at(-1), budget);
    assert.deepEqual(await settings.readFinancialBudgets(), saved);
    const historicBudget = { year: defaults.currentYear - 1, items: [] };
    const withHistory = await settings.upsertFinancialBudget(historicBudget);
    assert.equal(withHistory.currentYear, defaults.currentYear);
    assert.deepEqual(withHistory.budgets[0], historicBudget);
    assert.deepEqual(await settings.setCurrentFinancialBudget(historicBudget.year), {
      ...withHistory,
      currentYear: historicBudget.year,
    });
    await assert.rejects(() =>
      settings.writeFinancialBudgets({
        currentYear: defaults.currentYear,
        fiscalYearStartMonth: defaults.fiscalYearStartMonth,
        budgets: [
          {
            year: 2026,
            items: [
              { type: "income", category: "gifts", name: "Church", value: 5000 },
              { type: "income", category: "gifts", name: "Church", value: 100 },
            ],
          },
        ],
      }),
    );
    assert.equal((await settings.readFinancialBudgets()).currentYear, historicBudget.year);
  });

  it("sets the fiscal start month and keeps history while selecting the matching fiscal year", async () => {
    const original = await settings.readFinancialBudgets();
    const historicalBudget = { year: original.currentYear - 3, items: [] };
    await settings.upsertFinancialBudget(historicalBudget);

    const now = new Date();
    const expectedCurrentYear = financialBudgetYearForDate(
      now.getUTCFullYear(),
      now.getUTCMonth() + 1,
      7,
    );
    const updated = await settings.setFinancialFiscalYearStartMonth(7);

    assert.equal(updated.fiscalYearStartMonth, 7);
    assert.equal(updated.currentYear, expectedCurrentYear);
    assert.ok(updated.budgets.some(({ year }) => year === historicalBudget.year));
    assert.ok(updated.budgets.some(({ year }) => year === original.currentYear));
    assert.ok(updated.budgets.some(({ year }) => year === expectedCurrentYear));
    assert.deepEqual(await settings.readFinancialBudgets(), updated);
    await assert.rejects(() => settings.setFinancialFiscalYearStartMonth(13));
  });

  it("persists financial categories and names with their active states", async () => {
    const categories = {
      categories: [
        {
          type: "expense" as const,
          category: "food",
          active: false,
          names: [{ name: "Produce", active: false }],
        },
      ],
    };
    assert.deepEqual(await settings.writeFinancialCategories(categories), categories);
    assert.deepEqual(await settings.readFinancialCategories(), categories);
  });

  it("deletes only non-current budgets and keeps the required current budget", async () => {
    const currentYear = new Date().getFullYear();
    const currentBudget = { year: currentYear, items: [] };
    const historicalBudget = { year: currentYear - 1, items: [] };
    await settings.writeFinancialBudgets({
      currentYear,
      fiscalYearStartMonth: 1,
      budgets: [historicalBudget, currentBudget],
    });

    assert.equal(await settings.deleteFinancialBudget(currentYear), null);
    const deleted = await settings.deleteFinancialBudget(historicalBudget.year);
    assert.deepEqual(deleted, { currentYear, fiscalYearStartMonth: 1, budgets: [currentBudget] });
    assert.equal(await settings.deleteFinancialBudget(historicalBudget.year), null);
    assert.equal(await settings.deleteFinancialBudget(currentYear), null);
    assert.deepEqual(await settings.readFinancialBudgets(), {
      currentYear,
      fiscalYearStartMonth: 1,
      budgets: [currentBudget],
    });
  });

  it("uses no income bands when settings are missing or cleared", async () => {
    assert.deepEqual(await settings.readIncomeBands(), defaultIncomeBandSettings);
    assert.deepEqual((await settings.readConfiguration()).incomeBands, defaultIncomeBandSettings);
    assert.deepEqual(
      await settings.writeIncomeBands(defaultIncomeBandSettings),
      defaultIncomeBandSettings,
    );
    assert.deepEqual(await settings.readIncomeBands(), defaultIncomeBandSettings);
  });

  it("keeps the built-in admin role out of editable role settings", async () => {
    assert.deepEqual(await settings.readRoleAccess(), defaultRoleAccessSettings);
    const updated: RoleAccessSettings = {
      roles: [
        { id: "volunteer", label: "Volunteer", permissions: ["readContent"] },
        { id: "custom_helper", label: "Custom helper", permissions: ["manageUsers"] },
      ],
    };
    assert.deepEqual(await settings.writeRoleAccess(updated), updated);
    assert.deepEqual(await settings.readRoleAccess(), updated);
    assert.ok(!updated.roles.some(({ id }) => id === "admin"));
  });

  it("allows an empty custom role configuration because Admin is built in", async () => {
    const emptyConfiguration: RoleAccessSettings = { roles: [] };

    assert.deepEqual(await settings.writeRoleAccess(emptyConfiguration), emptyConfiguration);
    assert.deepEqual(await settings.readRoleAccess(), emptyConfiguration);
  });

  it("does not expose the built-in Admin mapping as editable role settings", async () => {
    const persisted = {
      roles: [
        { id: "volunteer", label: "Volunteer", permissions: ["readContent"] },
        { id: "admin", label: "Admin", permissions: ["readContent", "writeContent"] },
        { id: "custom_helper", label: "Custom helper", permissions: ["manageUsers"] },
      ],
    };
    await database.query('insert into "applicationSettings" (key, value) values ($1, $2)', [
      "role-access",
      JSON.stringify(persisted),
    ]);

    const roles = await settings.readRoleAccess();
    assert.deepEqual(
      roles.roles.map(({ id }) => id),
      ["volunteer", "custom_helper"],
    );
    assert.deepEqual(
      (
        await database.query('select value from "applicationSettings" where key = $1', [
          "role-access",
        ])
      ).rows,
      [{ value: persisted }],
    );
  });

  it("returns empty field configuration by default", async () => {
    const forms = await settings.readForms();

    assert.deepEqual(forms, { forms: [] });

    const clientFields = resolveForms(forms).forms.person.fields;
    assert.equal(clientFields.find(({ key }) => key === "gender")?.options.length, 5);
    assert.equal(clientFields.find(({ key }) => key === "firstName")?.isRequired, false);
    assert.equal(clientFields.find(({ key }) => key === "middleName")?.isRequired, false);
    assert.equal(clientFields.find(({ key }) => key === "idType")?.isRequired, false);
    assert.equal(clientFields.find(({ key }) => key === "middleName")?.label, "Middle initial");
    assert.equal(clientFields.find(({ key }) => key === "birthday")?.isNullable, true);
    assert.equal(clientFields.find(({ key }) => key === "email")?.inputType, "email");
    assert.equal(clientFields.find(({ key }) => key === "phone")?.inputType, "tel");
  });

  it("protects every time-entry field from configuration changes", async () => {
    const timeEntryFields = resolveForms(await settings.readForms()).forms.time_entry.fields;

    assert.deepEqual(
      timeEntryFields.map(({ key }) => key),
      ["personId", "clockedInAt", "clockedOutAt", "autoClockOutAt", "facilityId"],
    );
    assert.ok(timeEntryFields.every((field) => field.isProtected && field.isVisible));

    for (const field of timeEntryFields) {
      await assert.rejects(
        () =>
          settings.writeForms({
            forms: [
              {
                entityType: "time_entry",
                overrides: [{ key: field.key, label: "Changed", isVisible: false }],
                customFields: [],
              },
            ],
          }),
        /Protected field cannot be changed: time_entry\./,
      );
    }
  });

  it("declares the service category as a protected relationship field", async () => {
    const categoryField = resolveForms(await settings.readForms()).forms.service.fields.find(
      ({ key }) => key === "categoryId",
    );

    assert.ok(categoryField);
    assert.equal(categoryField.fieldType, "relationship");
    assert.equal(categoryField.referenceTarget, "serviceCategories");
    assert.equal(categoryField.isProtected, true);
  });

  it("persists built-in overrides and custom field definitions separately", async () => {
    const forms = {
      forms: [
        {
          entityType: "person" as const,
          overrides: [
            { key: "birthday", label: "Birth date", isVisible: false },
            {
              key: "gender",
              options: [{ value: "woman", label: "Woman" }],
            },
          ],
          customFields: [
            {
              key: "preferred_name",
              label: "Preferred name",
              fieldType: "text" as const,
              options: [],
            },
          ],
        },
      ],
    };

    await settings.writeForms(forms);
    const stored = await settings.readForms();
    assert.deepEqual(
      stored.forms.find(({ entityType }) => entityType === "person")?.overrides,
      forms.forms[0]?.overrides,
    );
    assert.deepEqual(
      stored.forms.find(({ entityType }) => entityType === "person")?.customFields,
      forms.forms[0]?.customFields,
    );
    assert.equal(stored.forms.length, forms.forms.length);

    const resolved = resolveForms(stored).forms.person;
    assert.equal(resolved.fields.find(({ key }) => key === "birthday")?.isVisible, false);
    assert.equal(resolved.fields.find(({ key }) => key === "birthday")?.label, "Birth date");
    assert.deepEqual(resolved.fields.find(({ key }) => key === "gender")?.options, [
      { value: "woman", label: "Woman" },
    ]);
    assert.equal(resolved.fields.find(({ key }) => key === "preferred_name")?.isProtected, false);
    assert.equal(resolved.fields.find(({ key }) => key === "preferred_name")?.isRequired, false);
    assert.equal(resolved.fields.find(({ key }) => key === "preferred_name")?.isNullable, false);
  });

  it("rejects invalid branding, income bands, and protected field overrides", async () => {
    await assert.rejects(() =>
      settings.writeBranding({ ...defaultBranding, primaryColor: "orange" }),
    );
    await assert.rejects(() =>
      settings.writeIncomeBands({
        ...defaultIncomeBandSettings,
        currency: "CAD",
        maxHouseholdSize: 2,
        bands: [
          {
            id: "high",
            label: "Higher limit",
            annualIncomeLimits: [20_000, 40_000],
          },
          {
            id: "low",
            label: "Lower limit",
            annualIncomeLimits: [10_000, 20_000],
          },
        ],
      }),
    );
    await assert.rejects(
      () =>
        settings.writeForms({
          forms: [
            {
              entityType: "household_member",
              overrides: [{ key: "name", label: "Changed name" }],
              customFields: [],
            },
          ],
        }),
      (error: unknown) =>
        error instanceof Error &&
        "statusCode" in error &&
        error.statusCode === 400 &&
        /Protected field cannot be changed/.test(error.message),
    );
    await assert.rejects(
      () =>
        settings.writeForms({
          forms: [
            {
              entityType: "time_entry",
              overrides: [],
              customFields: [{ key: "note", label: "Note", fieldType: "text", options: [] }],
            },
          ],
        }),
      /Custom fields are not supported for time_entry/,
    );
  });
});
