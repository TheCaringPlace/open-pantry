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

const volunteerFields = z.object({
  ...nameFields,
  birthday: z.iso.date().nullable().default(null).meta({
    title: "Birthday",
    fieldType: "date",
    required: false,
    nullable: true,
    isProtected: false,
  }),
  ...addressFields,
  ...contactFields,
  emergencyContactName: nullableText().meta({
    title: "Emergency contact name",
    fieldType: "text",
    required: false,
    isProtected: false,
  }),
  emergencyContactPhone: nullableText().meta({
    title: "Emergency contact phone",
    fieldType: "text",
    required: false,
    isProtected: false,
  }),
  status: text().meta({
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
  customFields: customFieldsSchema.default({}),
});

export const volunteerSchema = volunteerFields.extend({
  ...persistedObjectFields,
  birthdayMonth: z.number().nullable().default(null),
  birthdayDay: z.number().nullable().default(null),
});

export const volunteerCreateSchema = volunteerFields.omit({ userId: true });
export const volunteerUpdateSchema = volunteerCreateSchema.partial();
export const volunteerSelfUpdateSchema = volunteerUpdateSchema.omit({ status: true });
export const volunteerListResponseSchema = paginate(volunteerSchema);
export const volunteerDetailResponseSchema = z.object({ volunteer: volunteerSchema });
export const volunteerNamesResponseSchema = z.object({
  volunteers: z.array(z.object({ id: text(), name: text() })),
});
export const volunteerListQuerySchema = paginationQuerySchema;
export const volunteerAssociationSchema = z.object({ volunteerId: text().nullable() }).strict();
export const volunteerAssociationResponseSchema = z.object({
  volunteer: volunteerSchema.nullable(),
});

export type Volunteer = z.infer<typeof volunteerSchema>;
export type VolunteerCreateInput = z.infer<typeof volunteerCreateSchema>;
export type VolunteerUpdateInput = z.infer<typeof volunteerUpdateSchema>;
