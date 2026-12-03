import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import {
  defaultBranding,
  defaultIncomeBandSettings,
  defaultRoleAccessSettings,
  incomeBandSettingsSchema,
  financialBudgetYearForDate,
  reportsConfigurationSchema,
  resolveForms,
  systemConfigurationSchema,
  type RoleAccessSettings,
} from "@thecaringplace/open-pantry-contracts";
import { SettingsStore } from "../src/settings/settings-store.js";

void describe("SettingsStore", () => {
  let directory: string;
  let settings: SettingsStore;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "pantry-settings-"));
    settings = new SettingsStore(directory);
    await settings.initialize();
  });

  afterEach(async () => {
    settings.close();
    await rm(directory, { recursive: true, force: true });
  });

  it("returns default branding and persists branding updates", async () => {
    assert.deepEqual(await settings.readBranding(), defaultBranding);

    const updated = { ...defaultBranding, pantryName: "Neighborhood Pantry" };
    assert.deepEqual(await settings.writeBranding(updated), updated);
    assert.deepEqual(await settings.readBranding(), updated);
  });

  it("exports and imports a complete versioned system configuration", async () => {
    const configuration = await settings.readConfiguration();
    assert.equal(configuration.format, "open-pantry-configuration");
    assert.equal(configuration.version, 3);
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

  it("requires all canonical version 3 financial fields", async () => {
    const configuration = await settings.readConfiguration();
    const { financialBudgets: _financialBudgets, ...incomplete } = configuration;
    assert.equal(systemConfigurationSchema.safeParse(incomplete).success, false);
    assert.equal(
      systemConfigurationSchema.safeParse({ ...configuration, version: 1 }).success,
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
    const bands = {
      ...defaultIncomeBandSettings,
      bands: [
        { id: "low", label: "Low income", minPercent: 0, maxPercent: 100 },
        { id: "high", label: "Higher income", minPercent: 100, maxPercent: null },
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

  it("uses the 2026 contiguous-states guidelines by default", async () => {
    assert.deepEqual(await settings.readIncomeBands(), defaultIncomeBandSettings);
  });

  it("migrates the removed guideline year and defaults existing settings to USD", async () => {
    const settingsWithoutCurrency = {
      guidelineYear: 2026,
      annualGuidelines: defaultIncomeBandSettings.annualGuidelines,
      bands: defaultIncomeBandSettings.bands,
    };
    await writeFile(join(directory, "income-bands.json"), JSON.stringify(settingsWithoutCurrency));

    assert.deepEqual(await settings.readIncomeBands(), defaultIncomeBandSettings);
    assert.deepEqual(
      JSON.parse(await readFile(join(directory, "income-bands.json"), "utf8")),
      defaultIncomeBandSettings,
    );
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

  it("removes a legacy Admin mapping while preserving configured roles", async () => {
    await writeFile(
      join(directory, "role-access.json"),
      JSON.stringify({
        roles: [
          { id: "volunteer", label: "Volunteer", permissions: ["readContent"] },
          { id: "admin", label: "Admin", permissions: ["readContent", "writeContent"] },
          { id: "custom_helper", label: "Custom helper", permissions: ["manageUsers"] },
        ],
      }),
    );

    const migrated = await settings.readRoleAccess();
    assert.deepEqual(
      migrated.roles.map(({ id }) => id),
      ["volunteer", "custom_helper"],
    );
    assert.deepEqual(
      JSON.parse(await readFile(join(directory, "role-access.json"), "utf8")),
      migrated,
    );
  });

  it("removes and persists the retired sensitive-report permission", async () => {
    await writeFile(
      join(directory, "role-access.json"),
      JSON.stringify({
        roles: [
          {
            id: "reporter",
            label: "Reporter",
            permissions: ["viewReports", "viewSensitiveReports"],
          },
        ],
      }),
    );

    assert.deepEqual(await settings.readRoleAccess(), {
      roles: [{ id: "reporter", label: "Reporter", permissions: ["viewReports"] }],
    });
    assert.deepEqual(JSON.parse(await readFile(join(directory, "role-access.json"), "utf8")), {
      roles: [{ id: "reporter", label: "Reporter", permissions: ["viewReports"] }],
    });
  });

  it("migrates existing fixed monthly bands to one-person guideline percentages", async () => {
    await writeFile(
      join(directory, "income-bands.json"),
      JSON.stringify({
        bands: [
          { id: "low", label: "Low income", minMonthlyIncome: 0, maxMonthlyIncome: 1330 },
          { id: "high", label: "Higher income", minMonthlyIncome: 1330.01, maxMonthlyIncome: null },
        ],
      }),
    );

    const migrated = await settings.readIncomeBands();
    assert.deepEqual(migrated.bands, [
      { id: "low", label: "Low income", minPercent: 0, maxPercent: 100 },
      { id: "high", label: "Higher income", minPercent: 100, maxPercent: null },
    ]);
    assert.deepEqual(
      JSON.parse(await readFile(join(directory, "income-bands.json"), "utf8")),
      migrated,
    );
  });

  it("returns empty field configuration for every entity by default", async () => {
    const forms = await settings.readForms();

    assert.deepEqual(
      forms.forms.map(({ entityType, overrides, customFields }) => ({
        entityType,
        overrides,
        customFields,
      })),
      forms.forms.map(({ entityType }) => ({ entityType, overrides: [], customFields: [] })),
    );

    const clientFields = resolveForms(forms).forms.client.fields;
    assert.equal(clientFields?.find(({ key }) => key === "householdId")?.isProtected, true);
    assert.equal(clientFields?.find(({ key }) => key === "gender")?.options.length, 5);
    assert.equal(clientFields?.find(({ key }) => key === "firstName")?.isRequired, false);
    assert.equal(clientFields?.find(({ key }) => key === "middleName")?.isRequired, false);
    assert.equal(clientFields?.find(({ key }) => key === "householdId")?.isRequired, true);
    assert.equal(clientFields?.find(({ key }) => key === "birthday")?.isNullable, true);
    assert.equal(clientFields?.find(({ key }) => key === "email")?.inputType, "email");
    assert.equal(clientFields?.find(({ key }) => key === "phone")?.inputType, "tel");
  });

  it("protects every time-entry field from configuration changes", async () => {
    const timeEntryFields = resolveForms(await settings.readForms()).forms.time_entry.fields;

    assert.deepEqual(
      timeEntryFields?.map(({ key }) => key),
      ["volunteerId", "clockedInAt", "clockedOutAt", "autoClockOutAt", "facilityId"],
    );
    assert.ok(timeEntryFields?.every((field) => field.isProtected && field.isVisible));

    for (const field of timeEntryFields ?? []) {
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

    assert.equal(categoryField?.fieldType, "relationship");
    assert.equal(categoryField?.referenceTarget, "serviceCategories");
    assert.equal(categoryField?.isProtected, true);
  });

  it("migrates previously saved custom field definitions", async () => {
    await writeFile(
      join(directory, "forms.json"),
      JSON.stringify({
        forms: [
          {
            entityType: "client",
            fields: [
              {
                label: "Preferred name",
                fieldType: "text",
                isProtected: false,
                options: [],
              },
            ],
          },
        ],
      }),
    );

    const migrated = await settings.readForms();
    assert.deepEqual(
      migrated.forms.find(({ entityType }) => entityType === "client")?.customFields,
      [
        {
          key: "preferred_name",
          label: "Preferred name",
          fieldType: "text",
          options: [],
        },
      ],
    );
  });

  it("persists built-in overrides and custom field definitions separately", async () => {
    const forms = {
      forms: [
        {
          entityType: "client" as const,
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
      stored.forms.find(({ entityType }) => entityType === "client")?.overrides,
      forms.forms[0]?.overrides,
    );
    assert.deepEqual(
      stored.forms.find(({ entityType }) => entityType === "client")?.customFields,
      forms.forms[0]?.customFields,
    );
    assert.equal(stored.forms.length, forms.forms.length + 8);

    const resolved = resolveForms(stored).forms.client;
    assert.equal(resolved?.fields.find(({ key }) => key === "birthday")?.isVisible, false);
    assert.equal(resolved?.fields.find(({ key }) => key === "birthday")?.label, "Birth date");
    assert.deepEqual(resolved?.fields.find(({ key }) => key === "gender")?.options, [
      { value: "woman", label: "Woman" },
    ]);
    assert.equal(resolved?.fields.find(({ key }) => key === "preferred_name")?.isProtected, false);
    assert.equal(resolved?.fields.find(({ key }) => key === "preferred_name")?.isRequired, false);
    assert.equal(resolved?.fields.find(({ key }) => key === "preferred_name")?.isNullable, false);
  });

  it("rejects invalid branding, income bands, and protected field overrides", async () => {
    await assert.rejects(() =>
      settings.writeBranding({ ...defaultBranding, primaryColor: "orange" }),
    );
    await assert.rejects(() =>
      settings.writeIncomeBands({
        ...defaultIncomeBandSettings,
        bands: [{ id: "bad", label: "Bad range", minPercent: 100, maxPercent: 0 }],
      }),
    );
    await assert.rejects(
      () =>
        settings.writeForms({
          forms: [
            {
              entityType: "household",
              overrides: [{ key: "displayName", label: "Changed name" }],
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
