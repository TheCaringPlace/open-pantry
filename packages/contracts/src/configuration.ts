import { z } from "zod";
import { brandingSchema } from "./branding.js";
import { formsConfigurationSchema } from "./fields.js";
import { financialBudgetsSchema, financialCategoriesSchema } from "./financial-reports.js";
import { incomeBandSettingsSchema } from "./income-bands.js";
import { roleAccessSettingsSchema } from "./role-access.js";

export const systemConfigurationSchema = z
  .object({
    format: z.literal("open-pantry-configuration"),
    version: z.literal(3),
    branding: brandingSchema,
    forms: formsConfigurationSchema,
    incomeBands: incomeBandSettingsSchema,
    roleAccess: roleAccessSettingsSchema,
    financialCategories: financialCategoriesSchema,
    financialBudgets: financialBudgetsSchema,
  })
  .strict();

export type SystemConfiguration = z.infer<typeof systemConfigurationSchema>;
