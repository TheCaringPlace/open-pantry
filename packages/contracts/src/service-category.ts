import { z } from "zod";
import { paginate } from "./api.js";
import { persistedObjectFields, text } from "./common.js";
import { customFieldsSchema } from "./fields.js";

const serviceCategoryDetailsSchema = z.object({
  name: text().meta({
    title: "Name",
    fieldType: "text",
    isProtected: true,
  }),
  times: z.coerce.number().int().min(1).default(1).meta({
    title: "Times",
    fieldType: "number",
    isProtected: true,
  }),
  per: z.coerce.number().int().min(1).default(2).meta({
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
  recordBy: z.enum(["client", "household"]).default("household"),
  requirements: z.record(text(), z.boolean().default(false)).meta({
    title: "Requirements",
    fieldType: "array",
    isProtected: false,
    options: [
      {
        label: "Photo ID",
        value: "photoId",
      },
      {
        label: "Proof of Address",
        value: "proofOfAddress",
      },
      {
        label: "Signature",
        value: "signature",
      },
    ],
  }),
});

export const serviceCategorySchema = serviceCategoryDetailsSchema.extend({
  ...persistedObjectFields,
  customFields: customFieldsSchema,
});

export const serviceCategoryListResponseSchema = paginate(serviceCategorySchema);

export type ServiceCategory = z.infer<typeof serviceCategorySchema>;
