import { z } from "zod";
import { paginate } from "./api.js";
import { text, persistedObjectFields, type ExactOptionalProperties } from "./common.js";
import { financialAmountSchema } from "./financial-reports.js";

const defaultDonationTypeOptions = [
  { label: "Car", value: "Car" },
  { label: "Clothing", value: "Clothing" },
  { label: "Food", value: "Food" },
  { label: "Furniture", value: "Furniture" },
  { label: "Household", value: "Household" },
  { label: "Money", value: "Money" },
  { label: "Other", value: "Other" },
  { label: "School supplies", value: "School supplies" },
];

export const donationFieldsSchema = z
  .object({
    personId: text().meta({
      title: "Person",
      fieldType: "relationship",
      required: true,
      isProtected: true,
      referenceTarget: "people",
    }),
    campaignId: text().nullable().default(null).meta({
      title: "Campaign",
      fieldType: "relationship",
      nullable: true,
      isProtected: true,
      referenceTarget: "campaigns",
    }),
    date: z.iso.date().meta({
      title: "Date",
      fieldType: "date",
      required: true,
      isProtected: true,
    }),
    amount: financialAmountSchema.meta({
      title: "Amount",
      fieldType: "number",
      required: true,
      isProtected: true,
      min: 0,
      step: 0.01,
    }),
    type: text().max(80).meta({
      title: "Type",
      fieldType: "select",
      required: true,
      isProtected: false,
      options: defaultDonationTypeOptions,
    }),
  })
  .strict();

export const donationSchema = donationFieldsSchema.extend(persistedObjectFields);
export const donationUpdateSchema = donationFieldsSchema.partial();

export const donationListItemSchema = donationSchema.extend({
  personName: z.string(),
  campaignName: z.string().nullable(),
});

export const donationListResponseSchema = paginate(donationListItemSchema);

export type Donation = z.infer<typeof donationSchema>;
export type DonationListItem = z.infer<typeof donationListItemSchema>;
export type DonationCreateInput = ExactOptionalProperties<z.input<typeof donationFieldsSchema>>;
export type DonationUpdateInput = ExactOptionalProperties<z.input<typeof donationUpdateSchema>>;
