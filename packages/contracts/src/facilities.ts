import { z } from "zod";
import { paginate } from "./api.js";
import {
  addressFields,
  contactFields,
  persistedObjectFields,
  text,
  type ExactOptionalProperties,
} from "./common.js";
import { customFieldsSchema } from "./fields.js";

const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

const openSchema = z
  .object({ open: timeSchema, close: timeSchema })
  .refine((hours) => hours.close > hours.open, {
    message: "Closing time must be after opening time.",
  });
const hoursSchema = z.union([openSchema, z.object({ open: z.null(), close: z.null() })]);
const facilityHoursSchema = z.object({
  monday: hoursSchema,
  tuesday: hoursSchema,
  wednesday: hoursSchema,
  thursday: hoursSchema,
  friday: hoursSchema,
  saturday: hoursSchema,
  sunday: hoursSchema,
});
export const weekdays = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export type Weekday = (typeof weekdays)[number];

export const defaultFacilityHours = {
  monday: { open: null, close: null },
  tuesday: { open: null, close: null },
  wednesday: { open: null, close: null },
  thursday: { open: null, close: null },
  friday: { open: null, close: null },
  saturday: { open: null, close: null },
  sunday: { open: null, close: null },
} as const;

export const timezoneSchema = text().refine((timezone) => {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return formatter.resolvedOptions().timeZone.length > 0;
  } catch {
    return false;
  }
}, "Enter a valid IANA time zone, such as America/New_York.");

export const facilityDetailsSchema = z.object({
  name: text().meta({
    title: "Facility Name",
    fieldType: "text",
    required: true,
    isProtected: true,
  }),
  ...addressFields,
  active: z.boolean().default(true).meta({
    title: "Active",
    fieldType: "boolean",
    isProtected: true,
  }),
  ...contactFields,
  timezone: timezoneSchema.default("America/New_York").meta({
    title: "Time zone",
    fieldType: "select",
    required: true,
    isProtected: true,
    options: Intl.supportedValuesOf("timeZone").map((tz) => ({ label: tz, value: tz })),
  }),
  services: z.array(text()).meta({
    title: "Services",
    fieldType: "array",
    isProtected: true,
  }),
  hours: facilityHoursSchema.default(defaultFacilityHours).meta({
    title: "Facility hours",
    fieldType: "hours",
    required: false,
    isProtected: true,
  }),
  customFields: customFieldsSchema.default({}),
});

export const facilityUpdateSchema = facilityDetailsSchema.partial();

export const facilitySchema = facilityDetailsSchema.extend({
  hours: facilityHoursSchema,
  ...persistedObjectFields,
});

export const facilityListResponseSchema = paginate(facilitySchema);

export type Facility = z.infer<typeof facilitySchema>;
export type FacilityCreateInput = ExactOptionalProperties<z.input<typeof facilityDetailsSchema>>;
export type FacilityUpdateInput = ExactOptionalProperties<z.input<typeof facilityUpdateSchema>>;
