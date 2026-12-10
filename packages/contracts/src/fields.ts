import { z } from "zod";
import { text, type ExactOptionalProperties } from "./common.js";

export const fieldTypeSchema = z.enum([
  "income_expense",
  "text",
  "long_text",
  "number",
  "date",
  "datetime",
  "boolean",
  "select",
  "relationship",
  "array",
  "hours",
]);

export const customFieldTypeSchema = fieldTypeSchema.exclude([
  "relationship",
  "income_expense",
  "array",
  "hours",
]);

export const fieldEntitySchema = z.enum([
  "person",
  "household_member",
  "visit",
  "service",
  "service_administration",
  "user",
  "time_entry",
  "facility",
  "donation",
]);

export const fieldOptionSchema = z
  .object({
    value: text(),
    label: text(),
  })
  .strict();

export const customFieldKeySchema = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/);

export const fieldDefinitionSchema = z.object({
  label: text(),
  fieldType: fieldTypeSchema,
  isRequired: z.boolean(),
  isNullable: z.boolean(),
  isProtected: z.boolean(),
  options: z.array(fieldOptionSchema),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  referenceTarget: text().optional(),
  inputType: z.enum(["text", "email", "tel"]).optional(),
});

export const fieldOverrideSchema = z
  .object({
    key: z.string().trim().min(1),
    label: text().optional(),
    isVisible: z.boolean().optional(),
    options: z.array(fieldOptionSchema).optional(),
  })
  .strict();

export const customFieldDefinitionSchema = z
  .object({
    key: customFieldKeySchema,
    label: text(),
    fieldType: customFieldTypeSchema,
    options: z.array(fieldOptionSchema),
  })
  .strict();

export const formConfigurationSchema = z
  .object({
    entityType: fieldEntitySchema,
    overrides: z.array(fieldOverrideSchema).default([]),
    customFields: z.array(customFieldDefinitionSchema).default([]),
  })
  .strict()
  .superRefine((form, context) => {
    const overrideKeys = new Set<string>();
    form.overrides.forEach((override, index) => {
      if (overrideKeys.has(override.key)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate field override: ${override.key}`,
          path: ["overrides", index, "key"],
        });
      }
      overrideKeys.add(override.key);
    });

    const customKeys = new Set<string>();
    form.customFields.forEach((field, index) => {
      if (customKeys.has(field.key)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate custom field key: ${field.key}`,
          path: ["customFields", index, "key"],
        });
      }
      customKeys.add(field.key);
    });
  });

export const formsConfigurationSchema = z
  .object({
    forms: z.array(formConfigurationSchema),
  })
  .superRefine((configuration, context) => {
    const entityTypes = new Set<string>();
    configuration.forms.forEach((form, index) => {
      if (entityTypes.has(form.entityType)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate form configuration: ${form.entityType}`,
          path: ["forms", index, "entityType"],
        });
      }
      entityTypes.add(form.entityType);
    });
  });

export const formFieldSchema = fieldDefinitionSchema.extend({
  key: z.string().trim().min(1),
  isVisible: z.boolean(),
  isCustom: z.boolean(),
});

const formFieldsSchema = z.object({ fields: z.array(formFieldSchema) });

export const formsResponseSchema = z.object({
  forms: z.object({
    person: formFieldsSchema,
    household_member: formFieldsSchema,
    visit: formFieldsSchema,
    service: formFieldsSchema,
    service_administration: formFieldsSchema,
    user: formFieldsSchema,
    time_entry: formFieldsSchema,
    facility: formFieldsSchema,
    donation: formFieldsSchema,
  }),
});

export type FieldForm = z.infer<typeof formsResponseSchema>["forms"][FieldEntity];
export type FormsResponse = z.infer<typeof formsResponseSchema>;
export type FormConfiguration = z.infer<typeof formConfigurationSchema>;
export type FormsConfiguration = z.infer<typeof formsConfigurationSchema>;
export type FormsConfigurationResponse = ExactOptionalProperties<FormsConfiguration>;
export type FormsConfigurationRequest = z.input<typeof formsConfigurationSchema>;
export type FormsConfigurationInput = ExactOptionalProperties<
  z.input<typeof formsConfigurationSchema>
>;
export type FieldEntity = z.infer<typeof fieldEntitySchema>;

export const customFieldValueSchema = z.union([
  text(),
  z.number(),
  z.boolean(),
  z.array(text()),
  z.null(),
]);
export const customFieldsSchema = z
  .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), customFieldValueSchema)
  .default({});

export type FieldDefinition = z.infer<typeof fieldDefinitionSchema>;
export type FieldOverride = z.infer<typeof fieldOverrideSchema>;
export type CustomFieldDefinition = z.infer<typeof customFieldDefinitionSchema>;
export type FieldType = z.infer<typeof fieldTypeSchema>;
export type FieldOption = z.infer<typeof fieldOptionSchema>;
export type CustomFields = z.infer<typeof customFieldsSchema>;
