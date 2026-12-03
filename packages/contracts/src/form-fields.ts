import { z } from "zod";
import { clientSchema } from "./clients.js";
import { facilitySchema } from "./facilities.js";
import { householdDetailsSchema } from "./households.js";
import { serviceDefinitionSchema } from "./service-definitions.js";
import { timeEntryDetailSchema } from "./time-entry.js";
import { userSchema } from "./users.js";
import { volunteerSchema } from "./volunteers.js";
import { visitAdministrationSchema, visitSchema } from "./visits.js";
import {
  fieldEntitySchema,
  fieldOptionSchema,
  fieldTypeSchema,
  formFieldSchema,
  formsConfigurationSchema,
  formsResponseSchema,
  type FieldEntity,
  type FormsConfiguration,
  type FormsResponse,
} from "./fields.js";

export const entitySchemas = {
  household: householdDetailsSchema,
  client: clientSchema,
  visit: visitSchema,
  service: serviceDefinitionSchema,
  service_administration: visitAdministrationSchema,
  user: userSchema,
  volunteer: volunteerSchema,
  time_entry: timeEntryDetailSchema,
  facility: facilitySchema,
} as const;

export function supportsCustomFields(entityType: FieldEntity): boolean {
  return "customFields" in entitySchemas[entityType].shape;
}

type FieldMetadata = {
  title?: unknown;
  fieldType?: unknown;
  required?: unknown;
  nullable?: unknown;
  isProtected?: unknown;
  options?: unknown;
  min?: unknown;
  max?: unknown;
  step?: unknown;
  referenceTarget?: unknown;
  inputType?: unknown;
};

export class FormConfigurationError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "FormConfigurationError";
  }
}

export function getBuiltinFieldDefinitions(entityType: FieldEntity) {
  const schema = entitySchemas[entityType];
  return Object.entries(schema.shape).flatMap(([key, fieldSchema]) => {
    if (!(fieldSchema instanceof z.ZodType)) {
      return [];
    }
    const metadata = fieldSchema.meta() as FieldMetadata | undefined;
    if (
      !metadata ||
      typeof metadata.title !== "string" ||
      typeof metadata.isProtected !== "boolean"
    ) {
      return [];
    }
    const fieldType = fieldTypeSchema.safeParse(metadata.fieldType);
    if (!fieldType.success) {
      return [];
    }
    const options = fieldOptionSchema.array().safeParse(metadata.options ?? []);
    if (!options.success) {
      return [];
    }
    const referenceTarget =
      typeof metadata.referenceTarget === "string" ? metadata.referenceTarget : undefined;
    const inputType =
      metadata.inputType === "text" ||
      metadata.inputType === "email" ||
      metadata.inputType === "tel"
        ? metadata.inputType
        : undefined;
    const min = typeof metadata.min === "number" ? metadata.min : undefined;
    const max = typeof metadata.max === "number" ? metadata.max : undefined;
    const step = typeof metadata.step === "number" ? metadata.step : undefined;
    return [
      formFieldSchema.parse({
        key,
        label: metadata.title,
        fieldType: fieldType.data,
        isRequired: metadata.required === true,
        isNullable: metadata.nullable === true,
        isProtected: metadata.isProtected,
        isVisible: true,
        isCustom: false,
        options: options.data,
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(step !== undefined ? { step } : {}),
        ...(referenceTarget ? { referenceTarget } : {}),
        ...(inputType ? { inputType } : {}),
      }),
    ];
  });
}

export function normalizeFormsConfiguration(value: unknown): FormsConfiguration {
  const parsed = formsConfigurationSchema.parse(value);
  const formsByEntity = new Map(parsed.forms.map((form) => [form.entityType, form]));
  return formsConfigurationSchema.parse({
    forms: fieldEntitySchema.options.map(
      (entityType) =>
        formsByEntity.get(entityType) ?? { entityType, overrides: [], customFields: [] },
    ),
  });
}

export function validateFormsConfiguration(configuration: FormsConfiguration): void {
  for (const form of configuration.forms) {
    const builtins = getBuiltinFieldDefinitions(form.entityType);
    const builtinByKey = new Map(builtins.map((field) => [field.key, field]));
    for (const override of form.overrides) {
      const builtin = builtinByKey.get(override.key);
      if (!builtin) {
        throw new FormConfigurationError(
          `Unknown built-in field: ${form.entityType}.${override.key}`,
        );
      }
      if (builtin.isProtected) {
        throw new FormConfigurationError(
          `Protected field cannot be changed: ${form.entityType}.${override.key}`,
        );
      }
      if (override.options && builtin.options.length === 0) {
        throw new FormConfigurationError(
          `Field does not support options: ${form.entityType}.${override.key}`,
        );
      }
    }
    for (const customField of form.customFields) {
      if (!supportsCustomFields(form.entityType)) {
        throw new FormConfigurationError(`Custom fields are not supported for ${form.entityType}.`);
      }
      if (builtinByKey.has(customField.key)) {
        throw new FormConfigurationError(
          `Custom field key conflicts with a built-in field: ${form.entityType}.${customField.key}`,
        );
      }
    }
  }
}

export function resolveForms(configuration: FormsConfiguration): FormsResponse {
  validateFormsConfiguration(configuration);
  const formsByEntity = new Map(configuration.forms.map((form) => [form.entityType, form]));
  return formsResponseSchema.parse({
    forms: Object.fromEntries(
      fieldEntitySchema.options.map((entityType) => {
        const config = formsByEntity.get(entityType);
        const overrides = new Map(
          config?.overrides.map((override) => [override.key, override]) ?? [],
        );
        const builtins = getBuiltinFieldDefinitions(entityType).map((field) => {
          const override = overrides.get(field.key);
          return {
            ...field,
            ...(override?.label !== undefined ? { label: override.label } : {}),
            ...(override?.options ? { options: override.options } : {}),
            isVisible: override?.isVisible ?? true,
          };
        });
        const customFields = (config?.customFields ?? []).map((field) => ({
          ...field,
          isRequired: false,
          isNullable: false,
          isProtected: false,
          isVisible: true,
          isCustom: true,
        }));
        return [entityType, { fields: [...builtins, ...customFields] }];
      }),
    ),
  });
}
