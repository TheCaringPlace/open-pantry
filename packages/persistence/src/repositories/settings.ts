import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql, type Kysely } from "kysely";
import {
  brandingSchema,
  defaultBranding,
  formsConfigurationSchema,
  incomeBandSettingsSchema,
  defaultIncomeBandSettings,
  defaultRoleAccessSettings,
  type Branding,
  systemConfigurationSchema,
  type SystemConfiguration,
  type IncomeBandSettings,
  type FormsConfiguration,
  type FormsConfigurationRequest,
  type RoleAccessSettings,
  roleAccessSettingsSchema,
  validateFormsConfiguration,
  reportsConfigurationSchema,
  type ReportsConfiguration,
  type ReportsConfigurationRequest,
  financialBudgetSchema,
  financialBudgetsSchema,
  financialBudgetYearForDate,
  financialFiscalYearStartMonthSchema,
  financialCategoriesSchema,
  type FinancialCategories,
  type FinancialBudget,
  type FinancialBudgets,
  attachmentConfigurationSchema,
  type AttachmentConfiguration,
  defaultProductCategoriesConfiguration,
  productCategoriesVersionSchema,
  type ProductCategoriesVersion,
  orderFormsVersionSchema,
  type OrderFormsVersion,
} from "@thecaringplace/open-pantry-contracts";
import type { PersistenceDatabase } from "../index.js";
import { jsonb } from "../sql.js";
import defaultReports from "./default-reports.json" with { type: "json" };

const settingSchemas = {
  branding: brandingSchema,
  "product-categories": productCategoriesVersionSchema,
  "order-forms": orderFormsVersionSchema,
  "income-bands": incomeBandSettingsSchema,
  "role-access": roleAccessSettingsSchema,
  forms: formsConfigurationSchema,
  reports: reportsConfigurationSchema,
  "financial-budgets": financialBudgetsSchema,
  "financial-categories": financialCategoriesSchema,
  attachments: attachmentConfigurationSchema,
};

const legacyImportKey = "legacy-file-import";

export class SettingsRepository {
  constructor(private readonly db: Kysely<PersistenceDatabase>) {}

  async readBranding(): Promise<Branding> {
    return this.read("branding", defaultBranding, settingSchemas.branding);
  }

  async writeBranding(value: Branding): Promise<Branding> {
    return this.write("branding", value, settingSchemas.branding);
  }

  async readProductCategories(): Promise<ProductCategoriesVersion> {
    return this.read(
      "product-categories",
      { revision: null, configuration: defaultProductCategoriesConfiguration },
      settingSchemas["product-categories"],
    );
  }

  async writeProductCategories(value: ProductCategoriesVersion): Promise<ProductCategoriesVersion> {
    return this.write("product-categories", value, settingSchemas["product-categories"]);
  }

  async readOrderForms(): Promise<OrderFormsVersion> {
    return this.read("order-forms", { revision: null, forms: [] }, settingSchemas["order-forms"]);
  }

  async writeOrderForms(value: OrderFormsVersion): Promise<OrderFormsVersion> {
    return this.write("order-forms", value, settingSchemas["order-forms"]);
  }

  async readIncomeBands(): Promise<IncomeBandSettings> {
    return this.read("income-bands", defaultIncomeBandSettings, settingSchemas["income-bands"]);
  }

  async writeIncomeBands(value: IncomeBandSettings): Promise<IncomeBandSettings> {
    return this.write("income-bands", value, settingSchemas["income-bands"]);
  }

  async readRoleAccess(): Promise<RoleAccessSettings> {
    const saved = await this.read(
      "role-access",
      defaultRoleAccessSettings,
      settingSchemas["role-access"],
    );
    return editableRoles(saved);
  }

  async writeRoleAccess(value: RoleAccessSettings): Promise<RoleAccessSettings> {
    return this.write("role-access", editableRoles(value), settingSchemas["role-access"]);
  }

  async readForms(): Promise<FormsConfiguration> {
    return this.read("forms", { forms: [] }, settingSchemas.forms);
  }

  async writeForms(value: FormsConfigurationRequest): Promise<FormsConfiguration> {
    const validated = settingSchemas.forms.parse(value);
    validateFormsConfiguration(validated);
    return this.write("forms", validated, settingSchemas.forms);
  }

  async readReports(): Promise<ReportsConfiguration> {
    const validatedDefault = settingSchemas.reports.parse(defaultReports);
    return this.read("reports", validatedDefault, settingSchemas.reports);
  }

  async writeReports(value: ReportsConfigurationRequest): Promise<ReportsConfiguration> {
    return this.write("reports", value, settingSchemas.reports);
  }

  async readFinancialBudgets(): Promise<FinancialBudgets> {
    const year = new Date().getFullYear();
    return this.read(
      "financial-budgets",
      { currentYear: year, fiscalYearStartMonth: 1, budgets: [{ year, items: [] }] },
      settingSchemas["financial-budgets"],
    );
  }

  async writeFinancialBudgets(value: FinancialBudgets): Promise<FinancialBudgets> {
    return this.write("financial-budgets", value, settingSchemas["financial-budgets"]);
  }

  async upsertFinancialBudget(value: FinancialBudget): Promise<FinancialBudgets> {
    return this.withWriteLock(async (settings) => {
      const current = await settings.readFinancialBudgets();
      const budgets = current.budgets.filter(({ year }) => year !== value.year);
      budgets.push(financialBudgetSchema.parse(value));
      budgets.sort((left, right) => left.year - right.year);
      return settings.writeFinancialBudgets({ ...current, budgets });
    });
  }

  async setCurrentFinancialBudget(year: number): Promise<FinancialBudgets> {
    return this.withWriteLock(async (settings) => {
      const current = await settings.readFinancialBudgets();
      if (!current.budgets.some((budget) => budget.year === year)) {
        throw new Error(`No financial budget exists for ${year}.`);
      }
      return settings.writeFinancialBudgets({ ...current, currentYear: year });
    });
  }

  async setFinancialFiscalYearStartMonth(startMonth: number): Promise<FinancialBudgets> {
    const setting = financialFiscalYearStartMonthSchema.parse({ startMonth });
    const now = new Date();
    const currentYear = financialBudgetYearForDate(
      now.getUTCFullYear(),
      now.getUTCMonth() + 1,
      setting.startMonth,
    );
    return this.withWriteLock(async (settings) => {
      const current = await settings.readFinancialBudgets();
      const budgets = current.budgets;
      if (!budgets.some(({ year }) => year === currentYear)) {
        budgets.push({ year: currentYear, items: [] });
        budgets.sort((left, right) => left.year - right.year);
      }
      return settings.writeFinancialBudgets({
        ...current,
        currentYear,
        fiscalYearStartMonth: setting.startMonth,
        budgets,
      });
    });
  }

  async deleteFinancialBudget(year: number): Promise<FinancialBudgets | null> {
    return this.withWriteLock(async (settings) => {
      const current = await settings.readFinancialBudgets();
      if (year === current.currentYear || current.budgets.length <= 1) {
        return null;
      }
      const budgets = current.budgets.filter((budget) => budget.year !== year);
      if (budgets.length === current.budgets.length) {
        return null;
      }
      return settings.writeFinancialBudgets({ ...current, budgets });
    });
  }

  async readFinancialCategories(): Promise<FinancialCategories> {
    return this.read(
      "financial-categories",
      { categories: [] },
      settingSchemas["financial-categories"],
    );
  }

  async writeFinancialCategories(value: FinancialCategories): Promise<FinancialCategories> {
    return this.write("financial-categories", value, settingSchemas["financial-categories"]);
  }

  async readAttachmentConfiguration(): Promise<AttachmentConfiguration> {
    return this.read(
      "attachments",
      settingSchemas.attachments.parse({}),
      settingSchemas.attachments,
    );
  }

  async writeAttachmentConfiguration(
    value: AttachmentConfiguration,
  ): Promise<AttachmentConfiguration> {
    return this.write("attachments", value, settingSchemas.attachments);
  }

  async readConfiguration(): Promise<SystemConfiguration> {
    return this.db
      .transaction()
      .setIsolationLevel("repeatable read")
      .execute(async (transaction) => {
        const settings = new SettingsRepository(transaction);
        return systemConfigurationSchema.parse({
          format: "open-pantry-configuration",
          version: 1,
          branding: await settings.readBranding(),
          forms: await settings.readForms(),
          incomeBands: await settings.readIncomeBands(),
          roleAccess: await settings.readRoleAccess(),
          financialCategories: await settings.readFinancialCategories(),
          financialBudgets: await settings.readFinancialBudgets(),
          attachments: await settings.readAttachmentConfiguration(),
        });
      });
  }

  async writeConfiguration(value: SystemConfiguration): Promise<SystemConfiguration> {
    const configuration = systemConfigurationSchema.parse(value);
    validateFormsConfiguration(configuration.forms);

    const roleAccess = editableRoles(configuration.roleAccess);
    await this.db
      .insertInto("applicationSettings")
      .values([
        { key: "branding", value: jsonb(configuration.branding) },
        { key: "income-bands", value: jsonb(configuration.incomeBands) },
        { key: "role-access", value: jsonb(roleAccess) },
        { key: "forms", value: jsonb(configuration.forms) },
        { key: "financial-budgets", value: jsonb(configuration.financialBudgets) },
        { key: "financial-categories", value: jsonb(configuration.financialCategories) },
        { key: "attachments", value: jsonb(configuration.attachments) },
      ])
      .onConflict((conflict) =>
        conflict
          .column("key")
          .doUpdateSet((expression) => ({ value: expression.ref("excluded.value") })),
      )
      .execute();
    return { ...configuration, roleAccess };
  }

  async importLegacyFiles(directory: string, options: { allowMissingDirectory: boolean }) {
    return this.withWriteLock(async (settings) => {
      if (await settings.find(legacyImportKey)) {
        return null;
      }

      let filenames: string[];
      try {
        filenames = await readdir(directory);
      } catch (error) {
        if (
          options.allowMissingDirectory &&
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return null;
        }
        throw error;
      }

      const entries = [];
      for (const [key, schema] of Object.entries(settingSchemas)) {
        const filename = `${key}.json`;
        if (!filenames.includes(filename)) {
          continue;
        }
        try {
          const value: unknown = JSON.parse(await readFile(join(directory, filename), "utf8"));
          const validated = schema.parse(value);
          if (key === "forms") {
            validateFormsConfiguration(settingSchemas.forms.parse(validated));
          }
          entries.push({ key, value: jsonb(validated) });
        } catch (cause) {
          throw new Error(`Could not import legacy setting ${filename}: ${String(cause)}`, {
            cause,
          });
        }
      }

      if (entries.length === 0) {
        return null;
      }

      const inserted = await settings.db
        .insertInto("applicationSettings")
        .values([...entries, { key: legacyImportKey, value: jsonb(true) }])
        .onConflict((conflict) => conflict.column("key").doNothing())
        .returning("key")
        .execute();
      return inserted.flatMap(({ key }) => (key === legacyImportKey ? [] : [key]));
    });
  }

  private withWriteLock<T>(operation: (settings: SettingsRepository) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (transaction) => {
      // Serialize read-modify-write even when the setting has no row yet.
      await sql`lock table "applicationSettings" in share row exclusive mode`.execute(transaction);
      return operation(new SettingsRepository(transaction));
    });
  }

  private find(key: string) {
    return this.db
      .selectFrom("applicationSettings")
      .select("value")
      .where("key", "=", key)
      .executeTakeFirst();
  }

  private async read<T>(key: string, fallback: T, schema: { parse(value: unknown): T }) {
    const row = await this.find(key);
    return row ? schema.parse(row.value) : structuredClone(fallback);
  }

  private async write<T>(key: string, value: unknown, schema: { parse(value: unknown): T }) {
    const validated = schema.parse(value);
    await this.db
      .insertInto("applicationSettings")
      .values({ key, value: jsonb(validated) })
      .onConflict((conflict) =>
        conflict
          .column("key")
          .doUpdateSet((expression) => ({ value: expression.ref("excluded.value") })),
      )
      .execute();
    return validated;
  }
}

function editableRoles({ roles }: RoleAccessSettings): RoleAccessSettings {
  return { roles: roles.filter(({ id }) => id !== "admin") };
}
