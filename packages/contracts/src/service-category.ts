import { z } from "zod";
import { paginate } from "./api.js";
import { persistedObjectFields, text, type ExactOptionalProperties } from "./common.js";
import { customFieldsSchema } from "./fields.js";

export const serviceRequirementOptions = [
  { label: "Photo ID", value: "photoId" },
  { label: "Proof of Address", value: "proofOfAddress" },
  { label: "Signature", value: "signature" },
] as const;

export const serviceCategoryDetailsSchema = z.object({
  name: text().meta({
    title: "Name",
    fieldType: "text",
    isProtected: true,
  }),
  times: z.coerce.number<number>().int().min(1).default(1).meta({
    title: "Times",
    fieldType: "number",
    isProtected: true,
  }),
  per: z.coerce.number<number>().int().min(1).default(2).meta({
    title: "Per",
    fieldType: "number",
    isProtected: true,
  }),
  periodUnit: z
    .enum(["day", "week", "month", "year"])
    .default("week")
    .meta({
      title: "Period Unit",
      fieldType: "select",
      isProtected: true,
      options: [
        {
          label: "Day",
          value: "day",
        },
        {
          label: "Week",
          value: "week",
        },
        {
          label: "Month",
          value: "month",
        },
        {
          label: "Year",
          value: "year",
        },
      ],
    }),
  requirements: z.record(text(), z.boolean().default(false)).meta({
    title: "Requirements",
    fieldType: "array",
    isProtected: false,
    options: serviceRequirementOptions,
  }),
});

export const serviceCategorySchema = serviceCategoryDetailsSchema.extend({
  ...persistedObjectFields,
  customFields: customFieldsSchema,
});

export const serviceCategoryCreateSchema = serviceCategorySchema.omit({
  id: true,
  createdAt: true,
  createdBy: true,
  updatedAt: true,
  updatedBy: true,
});
export const serviceCategoryUpdateSchema = serviceCategoryCreateSchema.partial();

export const serviceCategoryListResponseSchema = paginate(serviceCategorySchema);

export type ServiceCategory = z.infer<typeof serviceCategorySchema>;
export type ServiceCategoryCreateInput = ExactOptionalProperties<
  z.input<typeof serviceCategoryCreateSchema>
>;
export type ServiceCategoryUpdateInput = ExactOptionalProperties<
  z.input<typeof serviceCategoryUpdateSchema>
>;
