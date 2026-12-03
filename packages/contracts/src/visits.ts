import { z } from "zod";
import { paginate, paginationQuerySchema } from "./api.js";
import { persistedObjectFields, text } from "./common.js";
import { customFieldsSchema } from "./fields.js";

export const visitStatusSchema = z.enum(["in_progress", "completed", "cancelled"]);

export const visitListQuerySchema = paginationQuerySchema.extend({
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
      recordBy: z.enum(["client", "household"]),
      previousUses: z.number().int(),
    }),
  ),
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
  customFields: customFieldsSchema,
});

export const visitFieldsSchema = z.object({
  occurredAt: z.iso.datetime({ offset: true }).meta({
    title: "Occurred At",
    fieldType: "datetime",
    required: true,
    isProtected: true,
  }),
  performedByVolunteerId: z.string().trim().min(1).nullable().meta({
    title: "Performed By",
    fieldType: "relationship",
    nullable: true,
    isProtected: true,
    referenceTarget: "volunteers",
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
    referenceTarget: "clients",
  }),
  administrations: z.array(visitAdministrationSchema).meta({
    title: "Administrations",
    fieldType: "relationship",
    isProtected: true,
    referenceTarget: "serviceDefinitions",
  }),
});

export const visitSchema = visitFieldsSchema.extend({
  ...persistedObjectFields,
  customFields: customFieldsSchema,
});
export const visitListItemSchema = visitSchema.extend({
  clientName: z.string(),
  performedByName: z.string().nullable(),
});
export const visitListResponseSchema = paginate(visitListItemSchema);

export type Visit = z.infer<typeof visitSchema>;
export type VisitListItem = z.infer<typeof visitListItemSchema>;
export type VisitAdministration = z.infer<typeof visitAdministrationSchema>;
export type VisitListQuery = z.infer<typeof visitListQuerySchema>;
export type VisitEligibilityResponse = z.infer<typeof visitEligibilityResponseSchema>;
