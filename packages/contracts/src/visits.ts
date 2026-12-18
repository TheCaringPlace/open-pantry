import { z } from "zod";
import { paginate, paginationQuerySchema } from "./api.js";
import { persistedObjectFields, text, type ExactOptionalProperties } from "./common.js";
import { clientVisitSnapshotSchema } from "./client-visit-data.js";
import { customFieldsSchema } from "./fields.js";
import { incomeBandResponseSchema, supportedCurrencyCodeSchema } from "./income-bands.js";
import { visitOrderSchema } from "./orders.js";

export const visitStatusSchema = z.enum(["in_progress", "completed", "cancelled"]);

export const visitCreateQuerySchema = z.object({
  id: z.uuid().optional(),
  snapshotOnly: z.enum(["true"]).optional(),
});

export const visitListQuerySchema = paginationQuerySchema.extend({
  sortBy: z.enum(["occurredAt", "createdAt", "status", "clientName", "performedByName"]).optional(),
  sortType: z.literal("text").optional(),
  clientId: text().optional(),
});

export const visitEligibilityQuerySchema = z.object({
  clientId: text(),
  occurredAt: z.iso.datetime({ offset: true }),
  serviceIds: z.union([z.array(text()), text()]).default([]),
});

export const visitEligibilityResponseSchema = z.object({
  ineligibleCategories: z.array(
    z.object({
      categoryId: text(),
      categoryName: text(),
      serviceNames: z.array(text()),
      times: z.number().int(),
      per: z.number().int(),
      periodUnit: z.enum(["day", "week", "month", "year"]),
      previousUses: z.number().int(),
    }),
  ),
});

export const visitIncomeBandPreviewRequestSchema = z.object({
  monthlyIncomeTotal: z.number().finite().nonnegative(),
  householdSize: z.number().int().positive(),
});

export const visitIncomeBandPreviewResponseSchema = z.object({
  incomeBand: incomeBandResponseSchema,
  currency: supportedCurrencyCodeSchema,
});

export const visitAdministrationSchema = z.object({
  serviceId: z.string().meta({
    title: "Service",
    fieldType: "relationship",
    required: true,
    isProtected: true,
    referenceTarget: "serviceDefinitions",
  }),
  serviceName: z.string(),
  quantity: z.number().meta({
    title: "Quantity",
    fieldType: "number",
    required: true,
    isProtected: true,
  }),
  comments: z.string().max(2000).optional(),
  customFields: customFieldsSchema,
});

export const visitFieldsSchema = z.object({
  occurredAt: z.iso.datetime({ offset: true }).meta({
    title: "Visit date",
    fieldType: "datetime",
    required: true,
    isProtected: true,
  }),
  performedByVolunteerId: z.string().trim().min(1).nullable().meta({
    title: "Performed By",
    fieldType: "relationship",
    nullable: true,
    isProtected: true,
    referenceTarget: "people",
  }),
  status: visitStatusSchema.meta({
    title: "Status",
    fieldType: "select",
    required: true,
    isProtected: true,
    options: [
      { value: "in_progress", label: "In progress" },
      { value: "completed", label: "Completed" },
      { value: "cancelled", label: "Cancelled" },
    ],
  }),
  legacyId: z.string().trim().max(80).meta({
    title: "Legacy ID",
    fieldType: "text",
    isProtected: false,
  }),
  clientId: text().meta({
    title: "Client",
    fieldType: "relationship",
    required: true,
    isProtected: true,
    referenceTarget: "people",
  }),
  administrations: z.array(visitAdministrationSchema).meta({
    title: "Administrations",
    fieldType: "relationship",
    isProtected: true,
    referenceTarget: "serviceDefinitions",
  }),
  clientSnapshot: clientVisitSnapshotSchema.nullable().default(null).meta({
    title: "Client data at visit",
    fieldType: "object",
    isProtected: true,
  }),
});

export const visitRecordSchema = visitFieldsSchema.extend({
  ...persistedObjectFields,
  customFields: customFieldsSchema,
});
export const visitSchema = visitRecordSchema.extend({
  order: visitOrderSchema.nullable().optional(),
});
export const visitInputSchema = visitRecordSchema.omit({
  id: true,
  createdBy: true,
  createdAt: true,
  updatedBy: true,
  updatedAt: true,
});
export const visitListItemSchema = visitSchema.extend({
  clientName: z.string(),
  performedByName: z.string().nullable(),
});
export const visitListResponseSchema = paginate(visitListItemSchema);

export type Visit = z.infer<typeof visitSchema>;
export type VisitInput = ExactOptionalProperties<z.input<typeof visitInputSchema>>;
export type VisitListItem = z.infer<typeof visitListItemSchema>;
export type VisitAdministration = z.infer<typeof visitAdministrationSchema>;
export type VisitListQuery = z.infer<typeof visitListQuerySchema>;
export type VisitEligibilityResponse = z.infer<typeof visitEligibilityResponseSchema>;
export type VisitIncomeBandPreviewRequest = z.infer<typeof visitIncomeBandPreviewRequestSchema>;
export type VisitIncomeBandPreviewResponse = z.infer<typeof visitIncomeBandPreviewResponseSchema>;
export type VisitEligibilityQuery = ExactOptionalProperties<
  z.input<typeof visitEligibilityQuerySchema>
>;
