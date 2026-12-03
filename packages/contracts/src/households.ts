import { z } from "zod";
import { paginate } from "./api.js";
import { addressFields, nullableText, persistedObjectFields, text } from "./common.js";
import { customFieldsSchema } from "./fields.js";
import { incomeBandResponseSchema } from "./income-bands.js";

const incomeExpenseSchema = z.object({
  label: z.string().trim().min(1).max(120),
  amount: z.number().min(0).default(0),
});

const MIN_HOUSEHOLD_MEMBERS = 1;

export const householdDetailsSchema = z.object({
  displayName: text().meta({
    title: "Household name",
    fieldType: "text",
    required: true,
    isProtected: true,
  }),
  homeless: z.boolean().default(false).meta({
    title: "Currently homeless",
    fieldType: "boolean",
    isProtected: false,
  }),
  ...addressFields,
  totalIndividuals: z
    .number()
    .int()
    .min(MIN_HOUSEHOLD_MEMBERS)
    .default(MIN_HOUSEHOLD_MEMBERS)
    .meta({
      title: "Total household members",
      fieldType: "number",
      required: true,
      min: MIN_HOUSEHOLD_MEMBERS,
      step: 1,
      isProtected: false,
    }),
  county: nullableText().meta({
    title: "County",
    fieldType: "text",
    isProtected: false,
  }),
  phone: nullableText().meta({
    title: "Phone",
    fieldType: "text",
    isProtected: false,
  }),
  income: z
    .array(incomeExpenseSchema)
    .default([])
    .meta({
      title: "Household income",
      fieldType: "income_expense",
      min: 0,
      step: 0.01,
      isProtected: false,
      options: [
        {
          label: "Salary",
          value: "salary",
        },
        {
          label: "TANF/AFDC",
          value: "tanf_afdc",
        },
        {
          label: "Food stamps",
          value: "food_stamps",
        },
        {
          label: "SSI",
          value: "ssi",
        },
        {
          label: "Medicaid",
          value: "medicaid",
        },
        {
          label: "Other",
          value: "other",
        },
      ],
    }),
  expense: z
    .array(incomeExpenseSchema)
    .default([])
    .meta({
      title: "Household expenses",
      fieldType: "income_expense",
      min: 0,
      step: 0.01,
      isProtected: false,
      options: [
        {
          label: "Housing",
          value: "housing",
        },
        {
          label: "Utilities",
          value: "utilities",
        },
        {
          label: "Medical",
          value: "medical",
        },
        {
          label: "Insurance",
          value: "insurance",
        },
        {
          label: "Cable",
          value: "cable",
        },
        {
          label: "Other",
          value: "other",
        },
      ],
    }),
  customFields: customFieldsSchema.default({}),
});

export const householdSchema = householdDetailsSchema.extend({
  totalIndividuals: z.coerce.number().min(MIN_HOUSEHOLD_MEMBERS),
  incomeTotal: z.coerce.number().min(0).default(0).meta({
    title: "Total household income",
    fieldType: "number",
    required: false,
    isProtected: false,
  }),
  incomeBand: incomeBandResponseSchema.meta({
    title: "Income band",
    fieldType: "select",
    required: false,
    isProtected: false,
  }),
  expenseTotal: z.coerce.number().min(0).default(0).meta({
    title: "Total household expenses",
    fieldType: "number",
    required: false,
    isProtected: false,
  }),
  ...persistedObjectFields,
});

export const householdListResponseSchema = paginate(householdSchema);

export type Household = z.infer<typeof householdSchema>;
