import { z } from "zod";
import { nullableText } from "./common.js";
import { householdMemberDetailsSchema } from "./household-members.js";
import { incomeBandResponseSchema } from "./income-bands.js";
import { serviceRequirementOptions } from "./service-category.js";

const incomeExpenseSchema = z.object({
  label: z.string().trim().min(1).max(120),
  amount: z.number().min(0).default(0),
});

const foodStampStatusOptions = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "pending", label: "Pending" },
  { value: "not_applicable", label: "Not applicable" },
];

export const referralSourceOptions = [
  { value: "Church", label: "Church" },
  { value: "Family member", label: "Family member" },
  { value: "Friend / neighbor", label: "Friend / neighbor" },
  { value: "Other", label: "Other" },
  { value: "Other social service staff", label: "Other social service staff" },
  { value: "Police", label: "Police" },
  { value: "Previous client", label: "Previous client" },
  { value: "School", label: "School" },
  { value: "Self", label: "Self" },
] as const;

export const clientVisitDataFieldsSchema = z.object({
  facilityId: nullableText().default(null).meta({
    title: "Facility",
    fieldType: "relationship",
    nullable: true,
    referenceTarget: "facilities",
    isProtected: false,
  }),
  income: z
    .array(incomeExpenseSchema)
    .default([])
    .meta({
      title: "Income",
      fieldType: "income_expense",
      min: 0,
      step: 0.01,
      isProtected: false,
      options: [
        { label: "Salary", value: "salary" },
        { label: "TANF/AFDC", value: "tanf_afdc" },
        { label: "Food stamps", value: "food_stamps" },
        { label: "SSI", value: "ssi" },
        { label: "Medicaid", value: "medicaid" },
        { label: "Other", value: "other" },
      ],
    }),
  expense: z
    .array(incomeExpenseSchema)
    .default([])
    .meta({
      title: "Expenses",
      fieldType: "income_expense",
      min: 0,
      step: 0.01,
      isProtected: false,
      options: [
        { label: "Housing", value: "housing" },
        { label: "Utilities", value: "utilities" },
        { label: "Medical", value: "medical" },
        { label: "Insurance", value: "insurance" },
        { label: "Cable", value: "cable" },
        { label: "Other", value: "other" },
      ],
    }),
  referralSource: nullableText().default(null).meta({
    title: "Referral source",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: referralSourceOptions,
  }),
  presentingNeed: nullableText()
    .default(null)
    .meta({
      title: "Presenting need",
      fieldType: "select",
      nullable: true,
      isProtected: false,
      options: [
        { value: "food", label: "Food" },
        { value: "housing", label: "Housing" },
        { value: "utilities", label: "Utilities" },
        { value: "clothing", label: "Clothing" },
        { value: "transportation", label: "Transportation" },
        { value: "other", label: "Other" },
      ],
    }),
  intakeDate: z.iso.date().nullable().default(null).meta({
    title: "Intake date",
    fieldType: "date",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  foodStampStatus: nullableText().default(null).meta({
    title: "Food-stamp status",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: foodStampStatusOptions,
  }),
  documentation: z.array(z.string().trim().min(1)).default([]).meta({
    title: "Documentation",
    fieldType: "select",
    isProtected: false,
    options: serviceRequirementOptions,
  }),
});

export const clientVisitSnapshotSchema = clientVisitDataFieldsSchema.extend({
  incomeBand: incomeBandResponseSchema.optional(),
  householdMembers: z
    .array(
      householdMemberDetailsSchema.extend({
        memberId: nullableText().default(null).meta({
          title: "Person household member reference",
          fieldType: "text",
          isProtected: true,
        }),
      }),
    )
    .default([]),
});

export type ClientVisitData = z.infer<typeof clientVisitDataFieldsSchema>;
export type ClientVisitSnapshot = z.infer<typeof clientVisitSnapshotSchema>;
