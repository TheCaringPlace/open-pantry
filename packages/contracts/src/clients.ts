import { z } from "zod";
import { paginate, paginationQuerySchema } from "./api.js";
import {
  contactFields,
  languageOptions,
  languageSchema,
  nameFields,
  nullableText,
  persistedObjectFields,
  text,
} from "./common.js";
import { customFieldsSchema } from "./fields.js";
import { householdDetailsSchema } from "./households.js";

const genderOptions = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "non_binary", label: "Non-binary" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_answer", label: "Prefer not to answer" },
];

const nationalityRaceOptions = [
  { value: "american_indian_or_alaska_native", label: "American Indian or Alaska Native" },
  { value: "asian", label: "Asian" },
  { value: "black_or_african_american", label: "Black or African American" },
  { value: "hispanic_or_latino", label: "Hispanic or Latino" },
  {
    value: "native_hawaiian_or_other_pacific_islander",
    label: "Native Hawaiian or Other Pacific Islander",
  },
  { value: "white", label: "White" },
  { value: "more_than_one_race", label: "More than one race" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_answer", label: "Prefer not to answer" },
];

const maritalStatusOptions = [
  { value: "single", label: "Single" },
  { value: "married", label: "Married" },
  { value: "separated", label: "Separated" },
  { value: "divorced", label: "Divorced" },
  { value: "widowed", label: "Widowed" },
];

export const clientDetailsSchema = z.object({
  ...nameFields,
  birthday: z.iso.date().nullable().meta({
    title: "Birthday",
    fieldType: "date",
    nullable: true,
    isProtected: false,
  }),
  gender: nullableText().meta({
    title: "Gender",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: genderOptions,
  }),
  nationalityRace: nullableText().meta({
    title: "Race / ethnicity",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: nationalityRaceOptions,
  }),
  maritalStatus: nullableText().meta({
    title: "Marital status",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: maritalStatusOptions,
  }),
  veteran: z.boolean().default(false).meta({
    title: "Veteran",
    fieldType: "boolean",
    isProtected: false,
  }),
  disabled: z.boolean().default(false).meta({
    title: "Has a disability",
    fieldType: "boolean",
    isProtected: false,
  }),
  householdId: text().meta({
    title: "Household",
    fieldType: "relationship",
    required: true,
    referenceTarget: "households",
    isProtected: true,
  }),
  facilityId: nullableText().meta({
    title: "Facility",
    fieldType: "relationship",
    nullable: true,
    referenceTarget: "facilities",
    isProtected: false,
  }),
  legacyId: nullableText().meta({
    title: "Legacy ID",
    fieldType: "text",
    nullable: true,
    isProtected: false,
  }),
  ...contactFields,
  okToText: z.boolean().default(false).meta({
    title: "Permission to text",
    fieldType: "boolean",
    isProtected: false,
  }),
  primaryLanguage: languageSchema.meta({
    title: "Primary language",
    fieldType: "select",
    required: true,
    isProtected: false,
    options: languageOptions,
  }),
});

export const clientSchema = clientDetailsSchema.extend({
  ...persistedObjectFields,
  customFields: customFieldsSchema.default({}),
});

export const clientListItemSchema = clientSchema.extend({ householdName: z.string() });
export const clientListResponseSchema = paginate(clientListItemSchema);
export type ClientListItem = z.infer<typeof clientListItemSchema>;
export const clientListQuerySchema = paginationQuerySchema.extend({
  householdId: text().optional(),
});
export type ClientListQuery = z.infer<typeof clientListQuerySchema>;
export const clientHouseholdSearchQuerySchema = z
  .object({ search: z.string().trim().min(1).max(200) })
  .strict();
export const clientHouseholdSearchResponseSchema = z
  .object({
    clients: z.array(
      z.object({
        id: text(),
        firstName: z.string().nullable(),
        middleName: z.string().nullable(),
        lastName: z.string().nullable(),
      }),
    ),
    households: z.array(z.object({ id: text(), displayName: text() })),
    hasMoreClients: z.boolean(),
    hasMoreHouseholds: z.boolean(),
  })
  .strict();
export const clientUpdateSchema = clientDetailsSchema.partial().extend({
  customFields: customFieldsSchema.optional(),
});

export const clientCreateSchema = z
  .union([
    z.object({
      householdId: text(),
    }),
    z.object({
      household: householdDetailsSchema,
    }),
  ])
  .and(clientDetailsSchema.omit({ householdId: true }))
  .and(z.object({ customFields: customFieldsSchema.optional() }));

export type ClientCreate = z.infer<typeof clientCreateSchema>;
export type ClientUpdate = z.infer<typeof clientUpdateSchema>;
export type Client = z.infer<typeof clientSchema>;
export type ClientHouseholdSearchResponse = z.infer<typeof clientHouseholdSearchResponseSchema>;
