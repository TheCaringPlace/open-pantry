import { useCallback, useEffect, useState } from "preact/hooks";
import {
  formatName,
  roundTimeEntryDuration,
  timeEntryCreateSchema,
  type Person,
} from "@thecaringplace/open-pantry-contracts";
import {
  createMyTimeEntry,
  createTimeEntry,
  deleteMyTimeEntry,
  deleteTimeEntry,
  getMyTimeEntry,
  getTimeEntry,
  updateMyTimeEntry,
  updateTimeEntry,
} from "./api.js";
import { getCurrentPerson, getPerson, listPeopleByRolePage } from "../people/api.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { FacilityPickerField } from "../components/FacilityPickerField.js";
import { PageHeading } from "../components/PageHeading.js";
import { ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import type { FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { Button } from "@thecaringplace/open-pantry-ui";
import {
  toIsoDateTime as toIsoTimestamp,
  toLocalDateTimeInput as toLocalDateTime,
} from "../shared/date-time.js";
import { useRecentItem } from "../home/useRecentItem.js";
import type { RecentItemReference } from "@thecaringplace/open-pantry-contracts";

type TimeEntryFields = {
  personId: string;
  facilityId: string;
  clockedInAt: string;
  clockedOutAt: string;
  autoClockOutAt: string;
};

export default function TimeEntryFormPage({
  canManageUsers = false,
  fixedPersonId,
  hideAutoClockOut = false,
  myTimeEntriesOnly = false,
  onClose,
  onSaved,
  timeEntryId,
}: {
  canManageUsers?: boolean;
  currentUserId?: string;
  fixedPersonId?: string;
  hideAutoClockOut?: boolean;
  myTimeEntriesOnly?: boolean;
  onClose?: () => void;
  onSaved?: () => void;
  timeEntryId?: string;
}) {
  let recentItem: RecentItemReference | null = null;
  if (!onClose && !onSaved && timeEntryId) {
    recentItem = {
      type: myTimeEntriesOnly ? "myTimeEntry" : "timeEntry",
      id: timeEntryId,
      link: `/portal/${myTimeEntriesOnly ? "my-time-entries" : "time-entries"}/${encodeURIComponent(timeEntryId)}`,
    };
  }
  useRecentItem(recentItem);
  const { fields, loading: fieldsLoading, error: fieldsError } = useFormFields("time_entry");
  const loadVolunteerPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) => listPeopleByRolePage(query, "volunteer"),
    [],
  );
  const [values, setValues] = useState<TimeEntryFields>(() => ({
    personId: "",
    facilityId: "",
    clockedInAt: toLocalDateTime(new Date().toISOString()),
    clockedOutAt: "",
    autoClockOutAt: "",
  }));
  const [loggedTimeOverride, setLoggedTimeOverride] = useState<string | null>(null);
  const [selectedVolunteer, setSelectedVolunteer] = useState<EntitySelection | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<EntitySelection | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialVolunteerId = timeEntryId
    ? null
    : (fixedPersonId ??
      (canManageUsers ? new URLSearchParams(window.location.search).get("personId") : null));

  useEffect(() => {
    let active = true;
    let loadInitialData: Promise<unknown> = Promise.resolve();
    if (timeEntryId) {
      const entryRequest = myTimeEntriesOnly
        ? getMyTimeEntry(timeEntryId)
        : getTimeEntry(timeEntryId);
      loadInitialData = entryRequest.then(async (entry) => {
        let volunteer: Person | null = null;
        if (myTimeEntriesOnly) {
          volunteer = await getCurrentPerson().catch(() => null);
        } else if (fixedPersonId) {
          volunteer = await getPerson(fixedPersonId).catch(() => null);
        } else if (!canManageUsers) {
          volunteer = await getPerson(entry.personId).catch(() => null);
        }
        if (active) {
          setSelectedVolunteer(
            volunteer?.id === entry.personId
              ? volunteerSelection(volunteer)
              : { id: entry.personId, label: "Resolving volunteer…" },
          );
          setSelectedFacility({ id: entry.facilityId, label: "Resolving facility…" });
          setValues({
            personId: entry.personId,
            facilityId: entry.facilityId,
            clockedInAt: toLocalDateTime(entry.clockedInAt),
            clockedOutAt: entry.clockedOutAt ? toLocalDateTime(entry.clockedOutAt) : "",
            autoClockOutAt: entry.autoClockOutAt ? toLocalDateTime(entry.autoClockOutAt) : "",
          });
          setLoggedTimeOverride(entry.clockedOutAt ? String(entry.loggedTime) : null);
        }
        return true;
      });
    } else if (myTimeEntriesOnly) {
      loadInitialData = getCurrentPerson().then((volunteer) => {
        if (active && volunteer) {
          setSelectedVolunteer(volunteerSelection(volunteer));
          setValues((current) => ({ ...current, personId: volunteer.id }));
        }
        if (!volunteer) {
          throw new Error("Your account is not associated with a volunteer record.");
        }
        return true;
      });
    } else if (initialVolunteerId) {
      loadInitialData = getPerson(initialVolunteerId).then((volunteer) => {
        if (active) {
          setSelectedVolunteer(volunteerSelection(volunteer));
          setValues((current) => ({ ...current, personId: volunteer.id }));
        }
        return true;
      });
    }
    void loadInitialData
      .then(() => {
        if (active) {
          setError(null);
        }
        return true;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load time entry.");
        }
        return true;
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [canManageUsers, fixedPersonId, initialVolunteerId, myTimeEntriesOnly, timeEntryId]);

  function updateField(key: keyof TimeEntryFields, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function renderField(field: FormField) {
    if (!isTimeEntryFieldKey(field.key)) {
      return null;
    }
    const key = field.key;
    if (hideAutoClockOut && key === "autoClockOutAt") {
      return null;
    }
    const value = values[key];

    if (field.fieldType === "relationship" && field.referenceTarget === "people") {
      if (fixedPersonId || !canManageUsers || myTimeEntriesOnly) {
        return (
          <section aria-label={`${field.label} selection`} class="space-y-1.5">
            <span class="block text-sm font-semibold text-slate-700">{field.label}</span>
            <p class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {selectedVolunteer?.label ?? "No linked volunteer record"}
            </p>
          </section>
        );
      }
      return (
        <EntityPicker<Person>
          emptyMessage="No volunteers found."
          getDescription={(volunteer) => volunteer.email ?? ""}
          getId={(volunteer) => volunteer.id}
          getLabel={formatName}
          label={field.label}
          loadById={getPerson}
          loadPage={loadVolunteerPage}
          required={field.isRequired}
          onSelect={(volunteer) => {
            setSelectedVolunteer(volunteerSelection(volunteer));
            updateField(key, volunteer.id);
          }}
          selected={selectedVolunteer}
        />
      );
    }

    if (field.fieldType === "relationship" && field.referenceTarget === "facilities") {
      return (
        <FacilityPickerField
          label={field.label}
          required={field.isRequired}
          onSelect={(facility) => {
            setSelectedFacility({ id: facility.id, label: facility.name || facility.id });
            updateField(key, facility.id);
          }}
          selected={selectedFacility}
        />
      );
    }

    return (
      <ConfiguredFieldRenderer
        alwaysVisible
        field={field}
        value={value}
        onChange={(nextValue) => updateField(key, typeof nextValue === "string" ? nextValue : "")}
      />
    );
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setError(null);
    const parsed = timeEntryCreateSchema.safeParse({
      personId: values.personId,
      facilityId: values.facilityId,
      clockedInAt: toIsoTimestamp(values.clockedInAt),
      clockedOutAt: values.clockedOutAt ? toIsoTimestamp(values.clockedOutAt) : null,
      autoClockOutAt: values.autoClockOutAt ? toIsoTimestamp(values.autoClockOutAt) : null,
      ...(loggedTimeOverride === null ? {} : { loggedTime: Number(loggedTimeOverride) }),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the time-entry details.");
      return;
    }
    const { loggedTime, ...timeEntryInput } = parsed.data;
    const input = loggedTime === undefined ? timeEntryInput : { ...timeEntryInput, loggedTime };
    setSaving(true);
    try {
      if (timeEntryId) {
        if (myTimeEntriesOnly) {
          await updateMyTimeEntry(timeEntryId, input);
        } else {
          await updateTimeEntry(timeEntryId, input);
        }
      } else if (myTimeEntriesOnly) {
        await createMyTimeEntry(input);
      } else {
        await createTimeEntry(input);
      }
      if (onSaved) {
        onSaved();
      } else {
        window.location.assign(
          myTimeEntriesOnly ? "/portal/my-time-entries" : "/portal/time-entries",
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save time entry.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!timeEntryId || !window.confirm("Delete this time entry?")) {
      return;
    }
    setSaving(true);
    try {
      if (myTimeEntriesOnly) {
        await deleteMyTimeEntry(timeEntryId);
      } else {
        await deleteTimeEntry(timeEntryId);
      }
      if (onSaved) {
        onSaved();
      } else {
        window.location.assign(
          myTimeEntriesOnly ? "/portal/my-time-entries" : "/portal/time-entries",
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete time entry.");
      setSaving(false);
    }
  }

  const content = (
    <>
      {(error || fieldsError) && (
        <p class="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error ?? fieldsError}
        </p>
      )}
      {loading || fieldsLoading ? (
        <output class="text-slate-600">Loading time entry…</output>
      ) : (
        <form class="space-y-5" onSubmit={submit}>
          {fields.map((field) => (
            <div key={field.key}>{renderField(field)}</div>
          ))}
          {values.clockedOutAt && (
            <label class="block space-y-1.5">
              <span class="block text-sm font-semibold text-slate-700">Duration (hours)</span>
              <input
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                min="0"
                step="any"
                type="number"
                value={
                  loggedTimeOverride ??
                  String(
                    roundTimeEntryDuration(
                      toIsoTimestamp(values.clockedInAt),
                      toIsoTimestamp(values.clockedOutAt),
                    ),
                  )
                }
                onInput={(event) =>
                  setLoggedTimeOverride(
                    event.currentTarget.value === "" ? null : event.currentTarget.value,
                  )
                }
              />
            </label>
          )}
          <div class="flex flex-wrap gap-3">
            <Button variant="primary" disabled={saving}>
              {(() => {
                if (saving) {
                  return "Saving…";
                }
                if (timeEntryId) {
                  return "Save changes";
                }
                return "Create time entry";
              })()}
            </Button>
            {onClose && (
              <Button onClick={onClose} type="button" variant="secondary">
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
      {timeEntryId && !loading && !fieldsLoading && (
        <DangerZone
          buttonLabel="Delete time entry"
          className={onClose ? "mt-6" : "mt-6 max-w-3xl"}
          disabled={saving}
          onDelete={() => void remove()}
        />
      )}
    </>
  );

  if (onClose) {
    return <div class="space-y-5">{content}</div>;
  }

  return (
    <>
      <PageHeading title={timeEntryId ? "Edit time entry" : "Add time entry"} />
      <AdminCard class="max-w-3xl space-y-5">{content}</AdminCard>
    </>
  );
}

function volunteerSelection(volunteer: Person): EntitySelection {
  return {
    id: volunteer.id,
    label: formatName(volunteer),
    ...(volunteer.email ? { description: volunteer.email } : {}),
  };
}

function isTimeEntryFieldKey(key: string): key is keyof TimeEntryFields {
  return (
    key === "personId" ||
    key === "facilityId" ||
    key === "clockedInAt" ||
    key === "clockedOutAt" ||
    key === "autoClockOutAt"
  );
}
