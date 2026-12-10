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
        { label: "Child support", value: "child_support" },
        { label: "Employment income", value: "employment_income" },
        { label: "Food stamps", value: "food_stamps" },
        {
          label: "Food stamps - applied for but not receiving",
          value: "food_stamps_applied_for_but_not_receiving",
        },
        { label: "Medicaid", value: "medicaid" },
        { label: "Medicare", value: "medicare" },
        { label: "No financial resources", value: "no_financial_resources" },
        { label: "Other", value: "other" },
        { label: "Pension", value: "pension" },
        { label: "Social Security", value: "social_security" },
        {
          label: "Social Security Disability Insurance (SSDI)",
          value: "social_security_disability_insurance_ssdi",
        },
        {
          label: "Supplemental Security Income (SSI)",
          value: "supplemental_security_income_ssi",
        },
        { label: "Unemployment benefits", value: "unemployment_benefits" },
        { label: "Veterans benefits", value: "veterans_benefits" },
        { label: "Welfare / cash benefit / TANF", value: "welfare_cash_benefit_tanf" },
        { label: "WIC", value: "wic" },
        {
          label: "WIC - applied for but not receiving",
          value: "wic_applied_for_but_not_receiving",
        },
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
        { label: "Cable", value: "cable" },
        { label: "Car insurance", value: "car_insurance" },
        { label: "Car payment", value: "car_payment" },
        { label: "Child Care", value: "child_care" },
        { label: "credit/loans", value: "credit_loans" },
        { label: "Gas / electric", value: "gas_electric" },
        { label: "Homeowners insurance", value: "homeowners_insurance" },
        { label: "Life insurance", value: "life_insurance" },
        { label: "Medical expenses", value: "medical_expenses" },
        { label: "Mortgage", value: "mortgage" },
        { label: "Phone", value: "phone" },
        { label: "Rent", value: "rent" },
        { label: "Taxes", value: "taxes" },
        { label: "Water", value: "water" },
        { label: "Other", value: "other" },
        { label: "Transportation", value: "transportation" },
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
