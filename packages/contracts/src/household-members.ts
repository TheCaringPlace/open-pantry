import { z } from "zod";
import { persistedObjectFields, text } from "./common.js";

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
