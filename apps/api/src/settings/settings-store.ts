import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  brandingSchema,
  defaultBranding,
  customFieldKeySchema,
  customFieldTypeSchema,
  fieldDefinitionSchema,
  formsConfigurationSchema,
  fieldEntitySchema,
  incomeBandSettingsSchema,
  defaultIncomeBandSettings,
  defaultRoleAccessSettings,
  normalizeFormsConfiguration,
  type Branding,
  systemConfigurationSchema,
  type SystemConfiguration,
  type IncomeBand,
  type IncomeBandSettings,
  type FormsConfiguration,
  type RoleAccessSettings,
  roleAccessSettingsSchema,
  validateFormsConfiguration,
  reportsConfigurationSchema,
  type ReportsConfiguration,
  financialBudgetSchema,
  financialBudgetsSchema,
  financialBudgetYearForDate,
  financialFiscalYearStartMonthSchema,
  financialCategoriesSchema,
  type FinancialCategories,
  type FinancialBudget,
  type FinancialBudgets,
} from "@thecaringplace/open-pantry-contracts";
import defaultReports from "../reports/default-reports.json" with { type: "json" };

const legacyFormsSchema = z.object({
  forms: z.array(
    z.object({
      entityType: fieldEntitySchema,
      fields: z.array(fieldDefinitionSchema.omit({ isRequired: true, isNullable: true })),
    }),
  ),
});

const legacyIncomeBandSettingsSchema = z.object({
  bands: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      minMonthlyIncome: z.number().min(0),
      maxMonthlyIncome: z.number().min(0).nullable(),
    }),
  ),
});

export class SettingsStore {
  constructor(private readonly directory: string) {}

  async initialize(): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
  }

  close(): void {}

  async readBranding(): Promise<Branding> {
    return this.read("branding.json", defaultBranding, brandingSchema);
  }

  async writeBranding(value: Branding): Promise<Branding> {
    return this.write("branding.json", value, brandingSchema);
  }

  async readIncomeBands(): Promise<IncomeBandSettings> {
    let saved: unknown;
    try {
      saved = JSON.parse(await readFile(join(this.directory, "income-bands.json"), "utf8"));
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return defaultIncomeBandSettings;
      }
      throw error;
    }

    const normalized = removeLegacyGuidelineYear(saved);
    const current = incomeBandSettingsSchema.safeParse(normalized.settings);
    if (current.success) {
      if (normalized.removed) {
        await this.writeIncomeBands(current.data);
      }
      return current.data;
    }
    const legacy = legacyIncomeBandSettingsSchema.safeParse(normalized.settings);
    if (!legacy.success) {
      return incomeBandSettingsSchema.parse(normalized.settings);
    }

    const migrated: IncomeBandSettings = {
      ...defaultIncomeBandSettings,
      bands: legacy.data.bands.map((band) => migrateLegacyIncomeBand(band)),
    };
    await this.writeIncomeBands(migrated);
    return migrated;
  }

  async writeIncomeBands(value: IncomeBandSettings): Promise<IncomeBandSettings> {
    return this.write("income-bands.json", value, incomeBandSettingsSchema);
  }

  async readRoleAccess(): Promise<RoleAccessSettings> {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(join(this.directory, "role-access.json"), "utf8"));
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return defaultRoleAccessSettings;
      }
      throw error;
    }
    let removedSensitiveReportPermission = false;
    const withoutSensitiveReportPermission =
      typeof raw === "object" && raw !== null && "roles" in raw && Array.isArray(raw.roles)
        ? {
            ...raw,
            roles: raw.roles.map((role: unknown) =>
              typeof role === "object" &&
              role !== null &&
              "permissions" in role &&
              Array.isArray(role.permissions)
                ? {
                    ...role,
                    permissions: role.permissions.filter((permission: unknown) => {
                      const keep = permission !== "viewSensitiveReports";
                      removedSensitiveReportPermission ||= !keep;
                      return keep;
                    }),
                  }
                : role,
            ),
          }
        : raw;
    const saved = roleAccessSettingsSchema.parse(withoutSensitiveReportPermission);
    const roles = saved.roles.filter((role) => role.id !== "admin");
    return roles.length === saved.roles.length && !removedSensitiveReportPermission
      ? saved
      : this.writeRoleAccess({ roles });
  }

  async writeRoleAccess(value: RoleAccessSettings): Promise<RoleAccessSettings> {
    return this.write(
      "role-access.json",
      { roles: value.roles.filter((role) => role.id !== "admin") },
      roleAccessSettingsSchema,
    );
  }

  async readForms(): Promise<FormsConfiguration> {
    try {
      const saved = JSON.parse(
        await readFile(join(this.directory, "forms.json"), "utf8"),
      ) as unknown;
      const current = formsConfigurationSchema.safeParse(saved);
      return current.success
        ? normalizeFormsConfiguration(current.data)
        : migrateLegacyForms(saved);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return normalizeFormsConfiguration({ forms: [] });
      }
      throw error;
    }
  }

  async writeForms(value: FormsConfiguration): Promise<FormsConfiguration> {
    const validated = normalizeFormsConfiguration(value);
    validateFormsConfiguration(validated);
    return this.write("forms.json", validated, formsConfigurationSchema);
  }

  async readReports(): Promise<ReportsConfiguration> {
    const validatedDefault = reportsConfigurationSchema.parse(defaultReports);
    return this.read("reports.json", validatedDefault, reportsConfigurationSchema);
  }

  async writeReports(value: ReportsConfiguration): Promise<ReportsConfiguration> {
    return this.write("reports.json", value, reportsConfigurationSchema);
  }

  async readFinancialBudgets(): Promise<FinancialBudgets> {
    let value: unknown;
    try {
      value = JSON.parse(await readFile(join(this.directory, "financial-budgets.json"), "utf8"));
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return defaultFinancialBudgets();
      }
      throw error;
    }
    return financialBudgetsSchema.parse(value);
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
    try {
      return financialCategoriesSchema.parse(
        JSON.parse(await readFile(join(this.directory, "financial-categories.json"), "utf8")),
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return { categories: [] };
      }
      throw error;
    }
  }

  async writeFinancialCategories(value: FinancialCategories): Promise<FinancialCategories> {
    return this.write("financial-categories.json", value, financialCategoriesSchema);
  }

  async readConfiguration(): Promise<SystemConfiguration> {
    return systemConfigurationSchema.parse({
      format: "open-pantry-configuration",
      version: 3,
      branding: await this.readBranding(),
      forms: await this.readForms(),
      incomeBands: await this.readIncomeBands(),
      roleAccess: await this.readRoleAccess(),
      financialCategories: await this.readFinancialCategories(),
      financialBudgets: await this.readFinancialBudgets(),
    });
  }

  async writeConfiguration(value: SystemConfiguration): Promise<SystemConfiguration> {
    const configuration = systemConfigurationSchema.parse(value);
    const forms = normalizeFormsConfiguration(configuration.forms);
    validateFormsConfiguration(forms);

    await this.writeBranding(configuration.branding);
    await this.writeIncomeBands(configuration.incomeBands);
    await this.writeRoleAccess(configuration.roleAccess);
    await this.writeForms(forms);
    await this.writeFinancialBudgets(configuration.financialBudgets);
    await this.writeFinancialCategories(configuration.financialCategories);
    return this.readConfiguration();
  }

  private async read<T>(filename: string, fallback: T, schema: { parse(value: unknown): T }) {
    try {
      return schema.parse(JSON.parse(await readFile(join(this.directory, filename), "utf8")));
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return fallback;
      }
      throw error;
    }
  }

  private async write<T>(filename: string, value: T, schema: { parse(value: unknown): T }) {
    const validated = schema.parse(value);
    await this.initialize();
    const target = join(this.directory, filename);
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(validated, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, target);
    return validated;
  }
}

function migrateLegacyIncomeBand(
  band: z.infer<typeof legacyIncomeBandSettingsSchema>["bands"][number],
): IncomeBand {
  return {
    id: band.id,
    label: band.label,
    minPercent: legacyMonthlyIncomeToPercent(band.minMonthlyIncome),
    maxPercent:
      band.maxMonthlyIncome === null ? null : legacyMonthlyIncomeToPercent(band.maxMonthlyIncome),
  };
}

function removeLegacyGuidelineYear(value: unknown): { settings: unknown; removed: boolean } {
  if (!isRecord(value)) {
    return { settings: value, removed: false };
  }

  const settings = { ...value };
  if (!Object.hasOwn(settings, "guidelineYear")) {
    return { settings: value, removed: false };
  }
  delete settings.guidelineYear;
  return { settings, removed: true };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function legacyMonthlyIncomeToPercent(monthlyIncome: number): number {
  return (
    Math.round(
      ((monthlyIncome * 12) / defaultIncomeBandSettings.annualGuidelines.householdSizes1To8[0]!) *
        10_000,
    ) / 100
  );
}

function defaultFinancialBudgets(): FinancialBudgets {
  const year = new Date().getFullYear();
  return { currentYear: year, fiscalYearStartMonth: 1, budgets: [{ year, items: [] }] };
}

function migrateLegacyForms(value: unknown): FormsConfiguration {
  const legacy = legacyFormsSchema.parse(value);
  return normalizeFormsConfiguration({
    forms: legacy.forms.map((form) => {
      const usedKeys = new Set<string>();
      const customFields = form.fields.flatMap((field) => {
        const fieldType = customFieldTypeSchema.safeParse(field.fieldType);
        if (field.isProtected || !fieldType.success) {
          return [];
        }
        const baseKey = field.label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 64);
        const normalizedBase = /^[a-z]/.test(baseKey) ? baseKey : `field_${baseKey}`;
        let candidate = normalizedBase;
        let suffix = 2;
        while (usedKeys.has(candidate) || !customFieldKeySchema.safeParse(candidate).success) {
          const suffixText = `_${suffix}`;
          candidate = `${normalizedBase.slice(0, 64 - suffixText.length)}${suffixText}`;
          suffix += 1;
        }
        usedKeys.add(candidate);
        return [
          {
            key: candidate,
            label: field.label,
            fieldType: fieldType.data,
            options: field.options,
          },
        ];
      });
      return { entityType: form.entityType, overrides: [], customFields };
    }),
  });
}
