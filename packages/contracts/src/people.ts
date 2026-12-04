import { z } from "zod";
import { paginate, paginationQuerySchema } from "./api.js";
import {
  addressFields,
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

export const personRoleSchema = z.enum(["client", "volunteer"]);
export const personRolesSchema = z.array(personRoleSchema).default([]);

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

/** Canonical profile fields shared by people regardless of their participation roles. */
export const personProfileSchema = z.object({
  ...nameFields,
  birthday: z.iso.date().nullable().default(null).meta({
    title: "Birthday",
    fieldType: "date",
    required: false,
    nullable: true,
    isProtected: false,
  }),
  address1: addressFields.address1.default(null),
  address2: addressFields.address2.default(null),
  city: addressFields.city.default(null),
  region: addressFields.region.default(null),
  postalCode: addressFields.postalCode.default(null),
  email: contactFields.email.default(null).meta({
    title: "Email",
    fieldType: "text",
    inputType: "email",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  phone: contactFields.phone.default(null).meta({
    title: "Phone",
    fieldType: "text",
    inputType: "tel",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  roles: personRolesSchema,
  gender: nullableText().default(null).meta({
    title: "Gender",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: genderOptions,
  }),
  nationalityRace: nullableText().default(null).meta({
    title: "Race / ethnicity",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: nationalityRaceOptions,
  }),
  maritalStatus: nullableText().default(null).meta({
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
  householdId: text().nullable().default(null).meta({
    title: "Household",
    fieldType: "relationship",
    required: false,
    nullable: true,
    referenceTarget: "households",
    isProtected: true,
  }),
  facilityId: nullableText().default(null).meta({
    title: "Facility",
    fieldType: "relationship",
    nullable: true,
    referenceTarget: "facilities",
    isProtected: false,
  }),
  legacyId: nullableText().default(null).meta({
    title: "Legacy ID",
    fieldType: "text",
    nullable: true,
    isProtected: false,
  }),
  okToText: z.boolean().default(false).meta({
    title: "Permission to text",
    fieldType: "boolean",
    isProtected: false,
  }),
  primaryLanguage: languageSchema.nullable().default(null).meta({
    title: "Primary language",
    fieldType: "select",
    required: false,
    nullable: true,
    isProtected: false,
    options: languageOptions,
  }),
  emergencyContactName: nullableText().default(null).meta({
    title: "Emergency contact name",
    fieldType: "text",
    required: false,
    isProtected: false,
  }),
  emergencyContactPhone: nullableText().default(null).meta({
    title: "Emergency contact phone",
    fieldType: "text",
    required: false,
    isProtected: false,
  }),
  status: nullableText()
    .default(null)
    .meta({
      title: "Status",
      fieldType: "select",
      required: true,
      isProtected: false,
      options: [
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
        { value: "suspended", label: "Suspended" },
      ],
    }),
  languages: z.array(languageSchema).default([]).meta({
    title: "Languages",
    fieldType: "select",
    required: false,
    isProtected: false,
    options: languageOptions,
  }),
  userId: text().nullable().default(null).meta({
    title: "Associated user",
    fieldType: "relationship",
    required: false,
    nullable: true,
    isProtected: true,
    referenceTarget: "user",
  }),
  customFields: customFieldsSchema,
});

/** The shared person record. Roles describe pantry participation, not account permissions. */
export const personSchema = personProfileSchema.extend({
  ...persistedObjectFields,
  roles: personRolesSchema,
  birthdayMonth: z.number().nullable().default(null),
  birthdayDay: z.number().nullable().default(null),
});

export const personListItemSchema = personSchema.extend({ householdName: z.string().nullable() });
export const personListResponseSchema = paginate(personListItemSchema);
export const personListQuerySchema = paginationQuerySchema.extend({
  role: personRoleSchema.optional(),
  householdId: text().optional(),
});

export const personCreateSchema = personProfileSchema
  .partial()
  .omit({ userId: true })
  .extend({
    roles: z.array(personRoleSchema).min(1),
    household: householdDetailsSchema.optional(),
  })
  .superRefine((person, context) => {
    if (person.roles.includes("client")) {
      if (!person.householdId && !person.household) {
        context.addIssue({
          code: "custom",
          path: ["householdId"],
          message: "A client role requires a household.",
        });
      }
      if (!person.primaryLanguage) {
        context.addIssue({
          code: "custom",
          path: ["primaryLanguage"],
          message: "A client role requires a primary language.",
        });
      }
    }
    if (person.roles.includes("volunteer") && !person.status) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message: "A volunteer role requires a status.",
      });
    }
  });

export const personUpdateSchema = personProfileSchema
  .omit({ userId: true })
  .partial()
  .extend({ roles: z.array(personRoleSchema).min(1).optional() })
  .strict();

/** Fields a linked person may update on their own profile. */
export const personSelfUpdateSchema = personProfileSchema
  .omit({
    roles: true,
    householdId: true,
    facilityId: true,
    legacyId: true,
    status: true,
    userId: true,
  })
  .partial()
  .strict();

export const peopleSearchQuerySchema = z
  .object({ search: z.string().trim().min(1).max(200) })
  .strict();
export const peopleSearchResponseSchema = z.object({
  people: z.array(
    z.object({
      id: text(),
      firstName: z.string().nullable(),
      middleName: z.string().nullable(),
      lastName: z.string().nullable(),
      roles: personRolesSchema,
    }),
  ),
  hasMore: z.boolean(),
});

export const peopleHouseholdSearchResponseSchema = z.object({
  people: z.array(
    z.object({
      id: text(),
      firstName: z.string().nullable(),
      middleName: z.string().nullable(),
      lastName: z.string().nullable(),
    }),
  ),
  households: z.array(z.object({ id: text(), displayName: z.string() })),
  hasMorePeople: z.boolean(),
  hasMoreHouseholds: z.boolean(),
});

export const personAssociationSchema = z.object({ personId: text().nullable() }).strict();
export const personAssociationResponseSchema = z.object({ person: personSchema.nullable() });

// Match Zod's nested optional input to the generated API client's exact optional-property types.
type ExactOptionalProperties<T> = T extends readonly (infer Item)[]
  ? ExactOptionalProperties<Item>[]
  : T extends object
    ? { [Key in keyof T]: ExactOptionalProperties<Exclude<T[Key], undefined>> }
    : T;

export type Person = z.infer<typeof personSchema>;
export type PersonListItem = z.infer<typeof personListItemSchema>;
export type PersonListQuery = z.infer<typeof personListQuerySchema>;
export type PersonCreate = ExactOptionalProperties<z.infer<typeof personCreateSchema>>;
export type PersonUpdate = ExactOptionalProperties<z.infer<typeof personUpdateSchema>>;
export type PersonSelfUpdate = ExactOptionalProperties<z.infer<typeof personSelfUpdateSchema>>;
export type PersonRole = z.infer<typeof personRoleSchema>;
export type PeopleSearchResponse = z.infer<typeof peopleSearchResponseSchema>;
export type PeopleHouseholdSearchResponse = z.infer<typeof peopleHouseholdSearchResponseSchema>;
