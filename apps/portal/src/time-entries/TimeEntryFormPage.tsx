import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { route } from "preact-router";
import { useToast } from "../components/ToastProvider.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  formatName,
  roundTimeEntryDuration,
  timeEntryCreateSchema,
  type Person,
  type TimeEntryCreateInput,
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
  const showToast = useToast();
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
  const queryClient = useQueryClient();
  const entryQuery = useQuery({
    queryKey: [myTimeEntriesOnly ? "my-time-entries" : "time-entries", timeEntryId],
    queryFn: () =>
      myTimeEntriesOnly ? getMyTimeEntry(timeEntryId ?? "") : getTimeEntry(timeEntryId ?? ""),
    enabled: Boolean(timeEntryId),
  });
  const currentPersonQuery = useQuery({
    queryKey: ["current-person"],
    queryFn: () => getCurrentPerson().catch(() => null),
    enabled: !timeEntryId && myTimeEntriesOnly,
  });
  const fixedVolunteerQuery = useQuery({
    queryKey: ["people", "volunteers", initialVolunteerId],
    queryFn: () => getPerson(initialVolunteerId ?? ""),
    enabled: Boolean(!timeEntryId && initialVolunteerId),
  });
  const entryVolunteerId = entryQuery.data?.personId;
  const entryVolunteerQuery = useQuery({
    queryKey: ["people", "volunteers", entryVolunteerId],
    queryFn: () => getPerson(entryVolunteerId ?? "").catch(() => null),
    enabled: Boolean(
      timeEntryId && !myTimeEntriesOnly && !fixedPersonId && !canManageUsers && entryVolunteerId,
    ),
  });
  const initializedForRef = useRef<string | null>(null);
  const saveMutation = useMutation({
    mutationFn: async ({
      input,
      id,
      onlyMine,
    }: {
      input: TimeEntryCreateInput;
      id?: string;
      onlyMine: boolean;
    }) => {
      if (id) {
        return onlyMine ? updateMyTimeEntry(id, input) : updateTimeEntry(id, input);
      }
      return onlyMine ? createMyTimeEntry(input) : createTimeEntry(input);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["time-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["my-time-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["my-time-total"] }),
        queryClient.invalidateQueries({ queryKey: ["time-entry-total"] }),
      ]);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: ({ id, onlyMine }: { id: string; onlyMine: boolean }) =>
      onlyMine ? deleteMyTimeEntry(id) : deleteTimeEntry(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["time-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["my-time-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["my-time-total"] }),
        queryClient.invalidateQueries({ queryKey: ["time-entry-total"] }),
      ]);
    },
  });

  useEffect(() => {
    const key = timeEntryId ?? (myTimeEntriesOnly ? "my-new" : (initialVolunteerId ?? "new"));
    if (initializedForRef.current === key) {
      return;
    }
    let volunteer = null;
    if (myTimeEntriesOnly) {
      volunteer = currentPersonQuery.data;
    } else if (timeEntryId && fixedPersonId) {
      volunteer = fixedVolunteerQuery.data;
    } else if (timeEntryId) {
      volunteer = entryVolunteerQuery.data;
    } else if (initialVolunteerId) {
      volunteer = fixedVolunteerQuery.data;
    }
    if (
      entryQuery.isError ||
      currentPersonQuery.isError ||
      fixedVolunteerQuery.isError ||
      entryVolunteerQuery.isError
    ) {
      const failure =
        entryQuery.error ??
        currentPersonQuery.error ??
        fixedVolunteerQuery.error ??
        entryVolunteerQuery.error;
      setError(failure instanceof Error ? failure.message : "Unable to load time entry.");
      setLoading(false);
      return;
    }
    if (
      entryQuery.isLoading ||
      currentPersonQuery.isLoading ||
      fixedVolunteerQuery.isLoading ||
      entryVolunteerQuery.isLoading
    ) {
      return;
    }
    if (myTimeEntriesOnly && !volunteer) {
      setError("Your account is not associated with a volunteer record.");
      setLoading(false);
      return;
    }
    initializedForRef.current = key;
    if (entryQuery.data) {
      const entry = entryQuery.data;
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
    } else if (volunteer) {
      setSelectedVolunteer(volunteerSelection(volunteer));
      setValues((current) => ({ ...current, personId: volunteer.id }));
    }
    setError(null);
    setLoading(false);
  }, [
    canManageUsers,
    currentPersonQuery.data,
    currentPersonQuery.error,
    currentPersonQuery.isError,
    currentPersonQuery.isPending,
    currentPersonQuery.isLoading,
    entryQuery.data,
    entryQuery.error,
    entryQuery.isError,
    entryQuery.isPending,
    entryQuery.isLoading,
    entryVolunteerQuery.data,
    entryVolunteerQuery.error,
    entryVolunteerQuery.isError,
    entryVolunteerQuery.isPending,
    entryVolunteerQuery.isLoading,
    fixedPersonId,
    fixedVolunteerQuery.data,
    fixedVolunteerQuery.error,
    fixedVolunteerQuery.isError,
    fixedVolunteerQuery.isPending,
    fixedVolunteerQuery.isLoading,
    initialVolunteerId,
    myTimeEntriesOnly,
    timeEntryId,
  ]);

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
          queryKey={["people", "volunteers"]}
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
      await saveMutation.mutateAsync({
        input,
        onlyMine: myTimeEntriesOnly,
        ...(timeEntryId ? { id: timeEntryId } : {}),
      });
      showToast(timeEntryId ? "Time entry saved." : "Time entry created.");
      if (onSaved) {
        onSaved();
      } else {
        route(myTimeEntriesOnly ? "/portal/my-time-entries" : "/portal/time-entries");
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
      await deleteMutation.mutateAsync({ id: timeEntryId, onlyMine: myTimeEntriesOnly });
      showToast("Time entry deleted.");
      if (onSaved) {
        onSaved();
      } else {
        route(myTimeEntriesOnly ? "/portal/my-time-entries" : "/portal/time-entries");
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
