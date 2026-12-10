import { z } from "zod";
import { persistedObjectFields, text } from "./common.js";
import { genderOptions, nationalityRaceOptions } from "./profile-options.js";

export const householdMemberRelationOptions = [
  { value: "Aunt / Uncle", label: "Aunt / Uncle" },
  { value: "Brother / Sister", label: "Brother / Sister" },
  { value: "Child / stepchild", label: "Child / stepchild" },
  { value: "Cousin", label: "Cousin" },
  { value: "Grandchild", label: "Grandchild" },
  { value: "Grandniece / grandnephew", label: "Grandniece / grandnephew" },
  { value: "Niece / nephew", label: "Niece / nephew" },
  { value: "Parent", label: "Parent" },
  { value: "Partner / spouse", label: "Partner / spouse" },
  { value: "Roommates", label: "Roommates" },
  { value: "Sibling", label: "Sibling" },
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
  relation: z.string().nullable().default(null).meta({
    title: "Relation",
    fieldType: "select",
    nullable: true,
    isProtected: false,
    options: householdMemberRelationOptions,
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
