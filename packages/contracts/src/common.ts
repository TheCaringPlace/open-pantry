import { z } from "zod";
import ISO6391 from "iso-639-1";

/** Preserve Zod's nested shapes while aligning optional properties with JSON object semantics. */
export type ExactOptionalProperties<T> = T extends readonly (infer Item)[]
  ? ExactOptionalProperties<Item>[]
  : T extends object
    ? { [Key in keyof T]: ExactOptionalProperties<Exclude<T[Key], undefined>> }
    : T;

export const languageSchema = z
  .string()
  .trim()
  .regex(/^[a-z]{2}(-[A-Z]{2})?$/);

export const text = () => z.string().trim().min(1);
export const nullableText = () => text().nullable().default(null).meta({ nullable: true });

export const nameFields = {
  firstName: text().nullable().meta({
    title: "First name",
    fieldType: "text",
    required: false,
    nullable: true,
    isProtected: true,
  }),
  middleName: z.string().trim().nullable().default("").meta({
    title: "Middle initial",
    fieldType: "text",
    required: false,
    nullable: true,
    isProtected: true,
  }),
  lastName: text().nullable().meta({
    title: "Last name",
    fieldType: "text",
    required: false,
    nullable: true,
    isProtected: true,
  }),
} as const;

export const contactFields = {
  email: z.email().trim().nullable().meta({
    title: "Email",
    fieldType: "text",
    inputType: "email",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  phone: nullableText().meta({
    title: "Phone",
    fieldType: "text",
    inputType: "tel",
    nullable: true,
    required: false,
    isProtected: false,
  }),
} as const;

export const addressFields = {
  address1: nullableText().meta({
    title: "Street address",
    fieldType: "text",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  address2: nullableText().meta({
    title: "Suite / apartment",
    fieldType: "text",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  city: nullableText().meta({
    title: "City",
    fieldType: "text",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  region: nullableText().meta({
    title: "State / region",
    fieldType: "text",
    nullable: true,
    required: false,
    isProtected: false,
  }),
  postalCode: nullableText().meta({
    title: "ZIP / postal code",
    fieldType: "text",
    nullable: true,
    required: false,
    isProtected: false,
  }),
} as const;

export const persistedObjectFields = {
  id: text(),
  createdBy: nullableText(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedBy: nullableText(),
  updatedAt: z.iso.datetime({ offset: true }),
} as const;

export const languageOptions = ISO6391.getLanguages(ISO6391.getAllCodes()).map(
  ({ code, name }) => ({
    value: code,
    label: name,
  }),
);

export function stripDiacritics(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

export const nameIdSchema = z.object({ id: z.string().min(1), name: z.string().min(1) });
