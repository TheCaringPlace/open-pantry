import { z } from "zod";
import { paginate, paginationQuerySchema } from "./api.js";
import {
  addressFields,
  contactFields,
  nameFields,
  nullableText,
  persistedObjectFields,
  text,
} from "./common.js";
import { customFieldsSchema } from "./fields.js";
import { clientVisitDataFieldsSchema } from "./client-visit-data.js";
import { householdMemberDetailsSchema, householdMemberSchema } from "./household-members.js";

export const personRoleSchema = z.enum(["client", "volunteer"]);
export const personRolesSchema = z.array(personRoleSchema).default([]);
export const volunteerBadgeTokenSchema = z.string().regex(/^\d{24}$/);
export const clientBadgeTokenSchema = z.string().regex(/^\d{24}$/);
export const volunteerBadgeStatusResponseSchema = z.object({
  active: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }).nullable(),
});
export const volunteerBadgeIssueResponseSchema = z.object({
  token: volunteerBadgeTokenSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type VolunteerBadgeStatusResponse = z.output<typeof volunteerBadgeStatusResponseSchema>;
export type VolunteerBadgeIssueResponse = z.output<typeof volunteerBadgeIssueResponseSchema>;
export const clientBadgeStatusResponseSchema = volunteerBadgeStatusResponseSchema;
export const clientBadgeIssueResponseSchema = volunteerBadgeIssueResponseSchema;
export type ClientBadgeStatusResponse = z.output<typeof clientBadgeStatusResponseSchema>;
export type ClientBadgeIssueResponse = z.output<typeof clientBadgeIssueResponseSchema>;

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
  alternatePhone: nullableText().default(null).meta({
    title: "Alternate phone",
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
  legacyId: nullableText().default(null).meta({
    title: "Legacy ID",
    fieldType: "text",
    nullable: true,
    isProtected: false,
  }),
  idType: nullableText()
    .default(null)
    .meta({
      title: "ID type",
      fieldType: "select",
      nullable: true,
      isProtected: false,
      options: [
        { value: "drivers_license", label: "Driver's license" },
        { value: "state_id", label: "State ID" },
        { value: "other", label: "Other" },
      ],
    }),
  idJurisdiction: nullableText().default(null).meta({
    title: "ID jurisdiction",
    fieldType: "text",
    nullable: true,
    isProtected: false,
  }),
  idNumber: nullableText().default(null).meta({
    title: "ID number",
    fieldType: "text",
    nullable: true,
    isProtected: false,
  }),
  ...clientVisitDataFieldsSchema.shape,
  incomeTotal: z.number().min(0).default(0).meta({
    title: "Total income",
    fieldType: "number",
    isProtected: true,
  }),
  expenseTotal: z.number().min(0).default(0).meta({
    title: "Total expenses",
    fieldType: "number",
    isProtected: true,
  }),
  incomeBand: z.object({ id: z.string(), label: z.string() }).nullable().default(null).meta({
    title: "Income band",
    fieldType: "select",
    nullable: true,
    isProtected: true,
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
  householdMembers: z.array(householdMemberSchema).default([]),
});

export const personListResponseSchema = paginate(personSchema);
export const personListQuerySchema = paginationQuerySchema.extend({
  role: personRoleSchema.optional(),
});

export const personCreateSchema = personProfileSchema
  .partial()
  .omit({ userId: true })
  .extend({
    roles: z.array(personRoleSchema).min(1),
    householdMembers: z.array(householdMemberDetailsSchema).default([]),
  })
  .superRefine((person, context) => {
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
  .extend({
    roles: z.array(personRoleSchema).min(1).optional(),
    householdMembers: z.array(householdMemberDetailsSchema).optional(),
  })
  .strict();

/** Fields a linked person may update on their own profile. */
export const personSelfUpdateSchema = personProfileSchema
  .omit({
    roles: true,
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

export const personAssociationSchema = z.object({ personId: text().nullable() }).strict();
export const personAssociationResponseSchema = z.object({ person: personSchema.nullable() });

// Match Zod's nested optional input to the generated API client's exact optional-property types.
type ExactOptionalProperties<T> = T extends readonly (infer Item)[]
  ? ExactOptionalProperties<Item>[]
  : T extends object
    ? { [Key in keyof T]: ExactOptionalProperties<Exclude<T[Key], undefined>> }
    : T;

export type Person = z.infer<typeof personSchema>;
export type PersonListQuery = z.infer<typeof personListQuerySchema>;
export type PersonCreate = ExactOptionalProperties<z.infer<typeof personCreateSchema>>;
export type PersonUpdate = ExactOptionalProperties<z.infer<typeof personUpdateSchema>>;
export type PersonSelfUpdate = ExactOptionalProperties<z.infer<typeof personSelfUpdateSchema>>;
export type HouseholdMemberDetailsInput = ExactOptionalProperties<
  z.infer<typeof householdMemberDetailsSchema>
>;
export type PersonRole = z.infer<typeof personRoleSchema>;
export type PeopleSearchResponse = z.infer<typeof peopleSearchResponseSchema>;
