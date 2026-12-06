import { z } from "zod";
import { persistedObjectFields, text } from "./common.js";
import { genderOptions, nationalityRaceOptions } from "./profile-options.js";

export const householdMemberDetailsSchema = z.object({
  name: text().meta({ title: "Name", fieldType: "text", required: true, isProtected: true }),
  dateOfBirth: z.iso.date().nullable().default(null).meta({
    title: "Date of birth",
    fieldType: "date",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  gender: z.string().nullable().default(null).meta({
    title: "Gender",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: genderOptions,
  }),
  nationalityRace: z.string().nullable().default(null).meta({
    title: "Race / ethnicity",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: nationalityRaceOptions,
  }),
  relation: z
    .string()
    .nullable()
    .default(null)
    .meta({
      title: "Relation",
      fieldType: "select",
      nullable: true,
      isProtected: false,
      options: [
        { value: "spouse", label: "Spouse / partner" },
        { value: "child", label: "Child" },
        { value: "parent", label: "Parent" },
        { value: "sibling", label: "Sibling" },
        { value: "grandparent", label: "Grandparent" },
        { value: "grandchild", label: "Grandchild" },
        { value: "other_relative", label: "Other relative" },
        { value: "other", label: "Other" },
      ],
    }),
  active: z.boolean().default(true).meta({
    title: "Active",
    fieldType: "boolean",
    isProtected: false,
  }),
});

export const householdMemberSchema = householdMemberDetailsSchema.extend({
  ...persistedObjectFields,
  personId: text(),
});

export type HouseholdMemberDetails = z.infer<typeof householdMemberDetailsSchema>;
export type HouseholdMember = z.infer<typeof householdMemberSchema>;
