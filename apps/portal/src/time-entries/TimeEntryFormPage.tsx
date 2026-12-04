import { useCallback, useEffect, useState } from "preact/hooks";
import {
  formatName,
  timeEntryDetailSchema,
  type Facility,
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
import { getFacility, listFacilitiesPage } from "../facilities/api.js";
import { getCurrentPerson, getPerson, listPeopleByRolePage } from "../people/api.js";
import { AdminCard } from "../components/AdminCard.js";
import { DangerZone } from "../components/DangerZone.js";
import { EntityPicker, type EntitySelection } from "../components/EntityPicker.js";
import { PageHeading } from "../components/PageHeading.js";
import { ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import type { FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";
import { Button } from "@thecaringplace/open-pantry-ui";
import { useRecentItem } from "../home/useRecentItem.js";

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
  useRecentItem(
    onClose || onSaved
      ? null
      : timeEntryId
        ? {
            type: myTimeEntriesOnly ? "myTimeEntry" : "timeEntry",
            id: timeEntryId,
            link: `/portal/${myTimeEntriesOnly ? "my-time-entries" : "time-entries"}/${encodeURIComponent(timeEntryId)}`,
          }
        : null,
  );
  const { fields, loading: fieldsLoading, error: fieldsError } = useFormFields("time_entry");
  const loadVolunteerPage = useCallback(
    (query: Parameters<typeof listPeopleByRolePage>[0]) => listPeopleByRolePage(query, "volunteer"),
    [],
  );
  const loadFacilityPage = useCallback(
    (query: Parameters<typeof listFacilitiesPage>[0]) => listFacilitiesPage(query),
    [],
  );
  const [values, setValues] = useState<TimeEntryFields>(() => ({
    personId: "",
    facilityId: "",
    clockedInAt: toLocalDateTime(new Date().toISOString()),
    clockedOutAt: "",
    autoClockOutAt: "",
  }));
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
    const loadInitialData = timeEntryId
      ? (myTimeEntriesOnly ? getMyTimeEntry(timeEntryId) : getTimeEntry(timeEntryId)).then(
          async (entry) => {
            const volunteer = myTimeEntriesOnly
              ? await getCurrentPerson().catch(() => null)
              : fixedPersonId
                ? await getPerson(fixedPersonId).catch(() => null)
                : canManageUsers
                  ? null
                  : await getPerson(entry.personId).catch(() => null);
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
            }
            return true;
          },
        )
      : myTimeEntriesOnly
        ? getCurrentPerson().then((volunteer) => {
            if (active && volunteer) {
              setSelectedVolunteer(volunteerSelection(volunteer));
              setValues((current) => ({ ...current, personId: volunteer.id }));
            }
            if (!volunteer) {
              throw new Error("Your account is not associated with a volunteer record.");
            }
            return true;
          })
        : initialVolunteerId
          ? getPerson(initialVolunteerId).then((volunteer) => {
              if (active) {
                setSelectedVolunteer(volunteerSelection(volunteer));
                setValues((current) => ({ ...current, personId: volunteer.id }));
              }
              return true;
            })
          : Promise.resolve();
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
        <EntityPicker<Facility>
          emptyMessage="No facilities found."
          getId={(facility) => facility.id}
          getLabel={(facility) => facility.name || facility.id}
          label={field.label}
          loadById={getFacility}
          loadPage={loadFacilityPage}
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
    const parsed = timeEntryDetailSchema.safeParse({
      personId: values.personId,
      facilityId: values.facilityId,
      clockedInAt: toIsoTimestamp(values.clockedInAt),
      clockedOutAt: values.clockedOutAt ? toIsoTimestamp(values.clockedOutAt) : null,
      autoClockOutAt: values.autoClockOutAt ? toIsoTimestamp(values.autoClockOutAt) : null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the time-entry details.");
      return;
    }
    setSaving(true);
    try {
      if (timeEntryId) {
        if (myTimeEntriesOnly) {
          await updateMyTimeEntry(timeEntryId, parsed.data);
        } else {
          await updateTimeEntry(timeEntryId, parsed.data);
        }
      } else if (myTimeEntriesOnly) {
        await createMyTimeEntry(parsed.data);
      } else {
        await createTimeEntry(parsed.data);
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
          <div class="flex flex-wrap gap-3">
            <Button variant="primary" disabled={saving}>
              {saving ? "Saving…" : timeEntryId ? "Save changes" : "Create time entry"}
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

function toLocalDateTime(value: string): string {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function toIsoTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}
