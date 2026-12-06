import { z } from "zod";
import { paginate } from "./api.js";
import { persistedObjectFields, text, type ExactOptionalProperties } from "./common.js";

export const campaignFieldsSchema = z.object({
  name: text().meta({ title: "Name", fieldType: "text", required: true, isProtected: true }),
  description: z.string().trim().default("").meta({
    title: "Description",
    fieldType: "long_text",
    isProtected: true,
  }),
  startDate: z.iso.date().nullable().default(null).meta({
    title: "Start date",
    fieldType: "date",
    isProtected: true,
  }),
  endDate: z.iso.date().nullable().default(null).meta({
    title: "End date",
    fieldType: "date",
    isProtected: true,
  }),
  target: z.number().int().min(0).meta({
    title: "Target",
    fieldType: "number",
    required: true,
    isProtected: true,
  }),
});

export const campaignDetailsSchema = campaignFieldsSchema.refine(
  (campaign) =>
    campaign.startDate === null ||
    campaign.endDate === null ||
    campaign.endDate >= campaign.startDate,
  {
    message: "End date must be on or after the start date.",
    path: ["endDate"],
  },
);

export const campaignUpdateSchema = campaignFieldsSchema.partial();

export const campaignSchema = z
  .object({ ...campaignFieldsSchema.shape, ...persistedObjectFields })
  .refine(
    (campaign) =>
      campaign.startDate === null ||
      campaign.endDate === null ||
      campaign.endDate >= campaign.startDate,
    {
      message: "End date must be on or after the start date.",
      path: ["endDate"],
    },
  );
export const campaignListResponseSchema = paginate(campaignSchema);
export type Campaign = z.infer<typeof campaignSchema>;
export type CampaignCreateInput = ExactOptionalProperties<z.input<typeof campaignDetailsSchema>>;
export type CampaignUpdateInput = ExactOptionalProperties<z.input<typeof campaignUpdateSchema>>;
