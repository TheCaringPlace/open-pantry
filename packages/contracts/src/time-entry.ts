import { z } from "zod";
import { paginate, paginationQuerySchema } from "./api.js";
import {
  nameIdSchema,
  persistedObjectFields,
  text,
  type ExactOptionalProperties,
} from "./common.js";
import { facilitySchema } from "./facilities.js";
import { volunteerBadgeTokenSchema } from "./people.js";
import { visitRecordSchema } from "./visits.js";
import { customFieldsSchema, formFieldSchema } from "./fields.js";

const timestampSchema = z.iso.datetime({ offset: true });

export const birthdaySchema = z
  .string()
  .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .refine((value) => {
    const month = Number(value.slice(0, 2));
    const day = Number(value.slice(3, 5));
    const date = new Date(2000, month - 1, day);
    return date.getMonth() === month - 1 && date.getDate() === day;
  }, "Enter a valid month and day.");

// Setup
export const timeTrackerFacilitiesResponseSchema = z.object({ facilities: z.array(nameIdSchema) });
export const timeTrackerSetupRequestSchema = z.object({
  facilityId: text(),
  setupCode: text(),
});
export const timeTrackerFacilitySchema = facilitySchema.pick({
  id: true,
  name: true,
  timezone: true,
  hours: true,
});
export const timeTrackerSetupResponseSchema = z.object({
  facility: timeTrackerFacilitySchema,
  token: text(),
});
export const timeTrackerSetupCodeResponseSchema = z.object({ setupCode: text() });

// Time Entry
const timeEntryDetailFields = z.object({
  personId: text().meta({
    title: "Volunteer",
    fieldType: "relationship",
    required: true,
    isProtected: true,
    referenceTarget: "people",
  }),
  clockedInAt: timestampSchema.meta({
    title: "Clocked in",
    fieldType: "datetime",
    required: true,
    isProtected: true,
  }),
  clockedOutAt: timestampSchema.nullable().default(null).meta({
    title: "Clocked out",
    fieldType: "datetime",
    required: false,
    nullable: true,
    isProtected: true,
  }),
  autoClockOutAt: timestampSchema.nullable().default(null).meta({
    title: "Auto clock out",
    fieldType: "datetime",
    required: false,
    nullable: true,
    isProtected: true,
  }),
  facilityId: text().meta({
    title: "Facility",
    fieldType: "relationship",
    required: true,
    referenceTarget: "facilities",
    isProtected: true,
  }),
});

function validateTimeEntry(entry: z.infer<typeof timeEntryDetailFields>, context: z.RefinementCtx) {
  const clockedInAt = Date.parse(entry.clockedInAt);
  if (entry.clockedOutAt && Date.parse(entry.clockedOutAt) < clockedInAt) {
    context.addIssue({
      code: "custom",
      path: ["clockedOutAt"],
      message: "Clock-out time must be on or after clock-in time.",
    });
  }
  if (entry.autoClockOutAt && Date.parse(entry.autoClockOutAt) <= clockedInAt) {
    context.addIssue({
      code: "custom",
      path: ["autoClockOutAt"],
      message: "Auto clock-out time must be after clock-in time.",
    });
  }
}

export const timeEntryDetailSchema = timeEntryDetailFields.superRefine(validateTimeEntry);
export const timeEntryCreateSchema = timeEntryDetailFields
  .extend({ loggedTime: z.number().min(0).optional() })
  .superRefine(validateTimeEntry);
export const timeEntryDetailPatchSchema = timeEntryDetailFields
  .partial()
  .extend({ loggedTime: z.number().min(0).optional() });

export const timeEntrySchema = timeEntryDetailSchema.extend({
  ...persistedObjectFields,
  loggedTime: z.number().min(0),
});

export const timeEntryListItemSchema = timeEntrySchema.extend({
  personName: text(),
  facilityName: text(),
});
export const timeEntryListResponseSchema = paginate(timeEntryListItemSchema);
export const timeEntryTotalResponseSchema = z.object({ totalHours: z.number().min(0) });
export const timeEntryListQuerySchema = paginationQuerySchema
  .omit({ sortBy: true, sortDirection: true, sortType: true })
  .extend({ personId: text().optional() });
export const timeEntryTotalQuerySchema = z.object({ personId: text() });

export function roundTimeEntryDuration(clockedInAt: string, clockedOutAt: string | null): number {
  if (!clockedOutAt) {
    return 0;
  }
  const elapsedMinutes = (Date.parse(clockedOutAt) - Date.parse(clockedInAt)) / 60_000;
  if (!Number.isFinite(elapsedMinutes)) {
    return 0;
  }
  const wholeQuarters = Math.floor(Math.max(0, elapsedMinutes) / 15);
  const remainderMinutes = Math.max(0, elapsedMinutes) - wholeQuarters * 15;
  return (wholeQuarters * 15 + (remainderMinutes >= 5 ? 15 : 0)) / 60;
}

// Volunteer Lookup
export const personLookupRequestSchema = z.object({
  facilityId: text(),
  lastName: text(),
  birthday: birthdaySchema,
  trackerToken: text(),
});
export const volunteerRegistrationRequestSchema = personLookupRequestSchema.extend({
  firstName: text().max(100),
  lastName: text().max(100),
  birthday: z.iso.date(),
});
export const personLookupResponseSchema = z.object({
  facilityId: text(),
  sessionToken: text(),
  displayName: text(),
  personId: text(),
  currentEntry: timeEntrySchema.nullable(),
});
export const volunteerBadgeLookupRequestSchema = z.object({
  facilityId: text(),
  badgeToken: volunteerBadgeTokenSchema,
  trackerToken: text(),
});

export const clockInRequestSchema = z.object({ sessionToken: text() });

export const clockInResponseSchema = z.object({
  timeEntry: timeEntrySchema,
  sessionToken: text(),
});

export const clockOutRequestSchema = z.object({ sessionToken: text() });

export const clockOutResponseSchema = z.object({
  id: timeEntrySchema.shape.id,
  clockedOutAt: timestampSchema,
});

// Client visit kiosk
export const clientKioskServicesResponseSchema = z.object({
  services: z.array(z.object({ id: text(), name: text() })),
  forms: z.object({
    visit: z.array(formFieldSchema),
    service_administration: z.array(formFieldSchema),
  }),
});
export const clientKioskServicesRequestSchema = z.object({
  facilityId: text(),
  trackerToken: text(),
});
export const clientBadgeLookupRequestSchema = z.object({
  facilityId: text(),
  badgeToken: volunteerBadgeTokenSchema,
  trackerToken: text(),
});
export const clientKioskLookupResponseSchema = z.object({
  facilityId: text(),
  sessionToken: text(),
  clientId: text(),
  displayName: text(),
  currentVisit: visitRecordSchema.nullable(),
});
export const clientKioskStartVisitRequestSchema = z.object({
  sessionToken: text(),
  occurredAt: timestampSchema,
  legacyId: z.string().trim().max(80).default(""),
  customFields: customFieldsSchema,
  administrations: z.array(
    z.object({
      serviceId: text(),
      serviceName: text(),
      quantity: z.number(),
      comments: z.string().max(2000),
      customFields: customFieldsSchema,
    }),
  ),
});
export const clientKioskStartVisitResponseSchema = z.object({
  visit: visitRecordSchema,
  sessionToken: text(),
});
export const clientKioskCompleteVisitRequestSchema = z.object({ sessionToken: text() });
export const clientKioskCompleteVisitResponseSchema = z.object({
  visitId: text(),
  completedAt: timestampSchema,
});

export type TimeTrackerFacility = z.infer<typeof timeTrackerFacilitySchema>;
export type TimeTrackerFacilityOption = z.infer<typeof nameIdSchema>;
export type TimeTrackerSetupRequest = z.infer<typeof timeTrackerSetupRequestSchema>;
export type TimeTrackerSetupResponse = z.infer<typeof timeTrackerSetupResponseSchema>;
export type PersonLookupRequest = z.infer<typeof personLookupRequestSchema>;
export type VolunteerRegistrationRequest = z.infer<typeof volunteerRegistrationRequestSchema>;
export type PersonLookupResponse = z.infer<typeof personLookupResponseSchema>;
export type VolunteerBadgeLookupRequest = z.infer<typeof volunteerBadgeLookupRequestSchema>;
export type TimeEntry = z.infer<typeof timeEntrySchema>;
export type TimeEntryCreateInput = ExactOptionalProperties<z.input<typeof timeEntryCreateSchema>>;
export type TimeEntryUpdateInput = ExactOptionalProperties<z.input<typeof timeEntryCreateSchema>>;
export type MyTimeEntryUpdateInput = ExactOptionalProperties<
  z.input<typeof timeEntryDetailPatchSchema>
>;
export type TimeEntryListItem = z.infer<typeof timeEntryListItemSchema>;
export type ClockInResponse = z.infer<typeof clockInResponseSchema>;
export type ClockOutResponse = z.infer<typeof clockOutResponseSchema>;
export type ClientBadgeLookupRequest = z.infer<typeof clientBadgeLookupRequestSchema>;
export type ClientKioskServicesRequest = z.infer<typeof clientKioskServicesRequestSchema>;
export type ClientKioskServicesResponse = z.infer<typeof clientKioskServicesResponseSchema>;
export type ClientKioskLookupResponse = z.infer<typeof clientKioskLookupResponseSchema>;
export type ClientKioskStartVisitRequest = z.infer<typeof clientKioskStartVisitRequestSchema>;
export type ClientKioskStartVisitResponse = z.infer<typeof clientKioskStartVisitResponseSchema>;
export type ClientKioskCompleteVisitResponse = z.infer<
  typeof clientKioskCompleteVisitResponseSchema
>;
