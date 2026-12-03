import { z } from "zod";
import { paginate } from "./api.js";
import { persistedObjectFields, text } from "./common.js";
import { customFieldsSchema } from "./fields.js";

export const serviceDefinitionFieldsSchema = z.object({
  name: text().meta({
    title: "Name",
    fieldType: "text",
    required: true,
    isProtected: true,
  }),
  description: z.string().trim().default("").meta({
    title: "Description",
    fieldType: "long_text",
    isProtected: true,
  }),
  categoryId: text().meta({
    title: "Category",
    fieldType: "relationship",
    required: true,
    isProtected: true,
    referenceTarget: "serviceCategories",
  }),
  active: z.boolean().meta({
    title: "Active",
    fieldType: "boolean",
    isProtected: true,
  }),
  customFields: customFieldsSchema,
});

export const serviceDefinitionSchema = serviceDefinitionFieldsSchema.extend({
  ...persistedObjectFields,
});

export const serviceDefinitionListResponseSchema = paginate(serviceDefinitionSchema);

export type ServiceDefinition = z.infer<typeof serviceDefinitionSchema>;
