import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pino from "pino";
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
} from "@thecaringplace/open-pantry-contracts";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import defaultReports from "../reports/default-reports.json" with { type: "json" };

const settingsLogger = pino({ level: config.logLevel, name: "settings-store" });

// FY 2026 HUD Section 8 income limits for the Cincinnati, OH-KY-IN HUD Metro FMR Area.
// https://www.huduser.gov/datasets/il/il2026/summary?hmfa=METRO17140M17140&reporttype=hmfa&year=2026
const cincinnatiHudIncomeBands: IncomeBandSettings = {
  currency: "USD",
  maxHouseholdSize: 8,
  bands: [
    {
      id: "extremely-low-income",
      label: "Extremely Low Income",
      annualIncomeLimits: [23_100, 26_400, 29_700, 33_000, 38_680, 44_360, 50_040, 55_720],
    },
    {
      id: "very-low-income",
      label: "Very Low Income",
      annualIncomeLimits: [38_500, 44_000, 49_500, 54_950, 59_350, 63_750, 68_150, 72_550],
    },
    {
      id: "low-income",
      label: "Low Income",
      annualIncomeLimits: [61_550, 70_350, 79_150, 87_900, 94_950, 102_000, 109_000, 116_050],
    },
  ],
};

function resolveIncomeBands(settings: IncomeBandSettings): IncomeBandSettings {
  return settings.bands.length === 0 ? structuredClone(cincinnatiHudIncomeBands) : settings;
}

export class SettingsStore {
  private readonly cache = new Map<string, unknown>();
  private readonly cacheVersions = new Map<string, number>();

  constructor(private readonly directory: string) {}

  async initialize(): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
  }

  close(): void {
    this.cache.clear();
    this.cacheVersions.clear();
  }

  async readBranding(): Promise<Branding> {
    return this.read("branding.json", defaultBranding, brandingSchema);
  }

  async writeBranding(value: Branding): Promise<Branding> {
    return this.write("branding.json", value, brandingSchema);
  }

  async readIncomeBands(): Promise<IncomeBandSettings> {
    const saved = await this.read(
      "income-bands.json",
      defaultIncomeBandSettings,
      incomeBandSettingsSchema,
    );
    return resolveIncomeBands(saved);
  }

  async writeIncomeBands(value: IncomeBandSettings): Promise<IncomeBandSettings> {
    const saved = await this.write("income-bands.json", value, incomeBandSettingsSchema);
    return resolveIncomeBands(saved);
  }

  async readRoleAccess(): Promise<RoleAccessSettings> {
    const saved = await this.read(
      "role-access.json",
      defaultRoleAccessSettings,
      roleAccessSettingsSchema,
    );
    return { roles: saved.roles.filter((role) => role.id !== "admin") };
  }

  async writeRoleAccess(value: RoleAccessSettings): Promise<RoleAccessSettings> {
    return this.write(
      "role-access.json",
      { roles: value.roles.filter((role) => role.id !== "admin") },
      roleAccessSettingsSchema,
    );
  }

  async readForms(): Promise<FormsConfiguration> {
    return this.read("forms.json", { forms: [] }, formsConfigurationSchema);
  }

  async writeForms(value: FormsConfigurationRequest): Promise<FormsConfiguration> {
    const validated = formsConfigurationSchema.parse(value);
    validateFormsConfiguration(validated);
    return this.write("forms.json", validated, formsConfigurationSchema);
  }

  async readReports(): Promise<ReportsConfiguration> {
    const validatedDefault = reportsConfigurationSchema.parse(defaultReports);
    return this.read("reports.json", validatedDefault, reportsConfigurationSchema);
  }

  async writeReports(value: ReportsConfigurationRequest): Promise<ReportsConfiguration> {
    return this.write("reports.json", value, reportsConfigurationSchema);
  }

  async readFinancialBudgets(): Promise<FinancialBudgets> {
    const year = new Date().getFullYear();
    return this.read(
      "financial-budgets.json",
      { currentYear: year, fiscalYearStartMonth: 1, budgets: [{ year, items: [] }] },
      financialBudgetsSchema,
    );
  }

  async writeFinancialBudgets(value: FinancialBudgets): Promise<FinancialBudgets> {
    return this.write("financial-budgets.json", value, financialBudgetsSchema);
  }

  async upsertFinancialBudget(value: FinancialBudget): Promise<FinancialBudgets> {
    const current = await this.readFinancialBudgets();
    const budgets = current.budgets.filter(({ year }) => year !== value.year);
    budgets.push(financialBudgetSchema.parse(value));
    budgets.sort((left, right) => left.year - right.year);
    return this.writeFinancialBudgets({ ...current, budgets });
  }

  async setCurrentFinancialBudget(year: number): Promise<FinancialBudgets> {
    const current = await this.readFinancialBudgets();
    if (!current.budgets.some((budget) => budget.year === year)) {
      throw new Error(`No financial budget exists for ${year}.`);
    }
    return this.writeFinancialBudgets({ ...current, currentYear: year });
  }

  async setFinancialFiscalYearStartMonth(startMonth: number): Promise<FinancialBudgets> {
    const current = await this.readFinancialBudgets();
    const setting = financialFiscalYearStartMonthSchema.parse({ startMonth });
    const now = new Date();
    const currentYear = financialBudgetYearForDate(
      now.getUTCFullYear(),
      now.getUTCMonth() + 1,
      setting.startMonth,
    );
    const budgets = current.budgets.some(({ year }) => year === currentYear)
      ? current.budgets
      : [...current.budgets, { year: currentYear, items: [] }].toSorted(
          (left, right) => left.year - right.year,
        );
    return this.writeFinancialBudgets({
      ...current,
      currentYear,
      fiscalYearStartMonth: setting.startMonth,
      budgets,
    });
  }

  async deleteFinancialBudget(year: number): Promise<FinancialBudgets | null> {
    const current = await this.readFinancialBudgets();
    if (year === current.currentYear || current.budgets.length <= 1) {
      return null;
    }
    const budgets = current.budgets.filter((budget) => budget.year !== year);
    if (budgets.length === current.budgets.length) {
      return null;
    }
    return this.writeFinancialBudgets({ ...current, budgets });
  }

  async readFinancialCategories(): Promise<FinancialCategories> {
    return this.read("financial-categories.json", { categories: [] }, financialCategoriesSchema);
  }

  async writeFinancialCategories(value: FinancialCategories): Promise<FinancialCategories> {
    return this.write("financial-categories.json", value, financialCategoriesSchema);
  }

  async readAttachmentConfiguration(): Promise<AttachmentConfiguration> {
    return this.read(
      "attachments.json",
      attachmentConfigurationSchema.parse({}),
      attachmentConfigurationSchema,
    );
  }

  async writeAttachmentConfiguration(
    value: AttachmentConfiguration,
  ): Promise<AttachmentConfiguration> {
    return this.write("attachments.json", value, attachmentConfigurationSchema);
  }

  async readConfiguration(): Promise<SystemConfiguration> {
    return systemConfigurationSchema.parse({
      format: "open-pantry-configuration",
      version: 1,
      branding: await this.readBranding(),
      forms: await this.readForms(),
      incomeBands: await this.readIncomeBands(),
      roleAccess: await this.readRoleAccess(),
      financialCategories: await this.readFinancialCategories(),
      financialBudgets: await this.readFinancialBudgets(),
      attachments: await this.readAttachmentConfiguration(),
    });
  }

  async writeConfiguration(value: SystemConfiguration): Promise<SystemConfiguration> {
    const configuration = systemConfigurationSchema.parse(value);
    validateFormsConfiguration(configuration.forms);

    await this.writeBranding(configuration.branding);
    await this.writeIncomeBands(configuration.incomeBands);
    await this.writeRoleAccess(configuration.roleAccess);
    await this.writeForms(configuration.forms);
    await this.writeFinancialBudgets(configuration.financialBudgets);
    await this.writeFinancialCategories(configuration.financialCategories);
    await this.writeAttachmentConfiguration(configuration.attachments);
    return this.readConfiguration();
  }

  private async read<T>(filename: string, fallback: T, schema: { parse(value: unknown): T }) {
    const cached = this.cache.get(filename);
    if (cached !== undefined) {
      settingsLogger.debug(
        { event: "settings.read", setting: filename, source: "cache" },
        "Read setting from cache",
      );
      return structuredClone(schema.parse(cached));
    }

    const version = this.cacheVersions.get(filename) ?? 0;
    let value: T;
    try {
      value = schema.parse(JSON.parse(await readFile(join(this.directory, filename), "utf8")));
      settingsLogger.info(
        { event: "settings.read", setting: filename, source: "file" },
        "Read setting",
      );
      return value;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        settingsLogger.info(
          { event: "settings.read", setting: filename, source: "default" },
          "Read setting default",
        );
        value = fallback;
      } else {
        throw error;
      }
    }

    if ((this.cacheVersions.get(filename) ?? 0) !== version) {
      const latest = this.cache.get(filename);
      if (latest !== undefined) {
        return structuredClone(schema.parse(latest));
      }
    }

    this.cache.set(filename, structuredClone(value));
    return structuredClone(value);
  }

  private async write<Output>(
    filename: string,
    value: unknown,
    schema: { parse(value: unknown): Output },
  ): Promise<Output> {
    const validated = schema.parse(value);
    await this.initialize();
    const target = join(this.directory, filename);
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(validated, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, target);
    this.cacheVersions.set(filename, (this.cacheVersions.get(filename) ?? 0) + 1);
    this.cache.set(filename, structuredClone(validated));
    settingsLogger.info({ event: "settings.write", setting: filename }, "Wrote setting");
    return structuredClone(validated);
  }
}
