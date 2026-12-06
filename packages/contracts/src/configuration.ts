import { z } from "zod";
import type { ExactOptionalProperties } from "./common.js";
import { brandingSchema } from "./branding.js";
import { formsConfigurationSchema } from "./fields.js";
import { financialBudgetsSchema, financialCategoriesSchema } from "./financial-reports.js";
import { incomeBandSettingsSchema } from "./income-bands.js";
import { roleAccessSettingsSchema } from "./role-access.js";

export const attachmentConfigurationSchema = z
  .object({
    tags: z
      .array(z.string().trim().min(1).max(40))
      .max(100)
      .default(["Benefits", "Identity", "Medical", "Other"]),
  })
  .strict();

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
    attachments: attachmentConfigurationSchema.default({
      tags: ["Benefits", "Identity", "Medical", "Other"],
    }),
  })
  .strict();

export type SystemConfiguration = z.infer<typeof systemConfigurationSchema>;
export type AttachmentConfiguration = z.infer<typeof attachmentConfigurationSchema>;
export type SystemConfigurationInput = ExactOptionalProperties<
  z.input<typeof systemConfigurationSchema>
>;
