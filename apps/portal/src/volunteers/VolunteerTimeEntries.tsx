import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { Plus, X } from "lucide-preact";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import {
  timeEntryListItemSchema,
  type TimeEntryListItem,
} from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { SearchField } from "../components/SearchField.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { usePagedData } from "../components/usePagedData.js";
import { getTimeEntryTotal, listTimeEntries } from "../time-entries/api.js";
import TimeEntryFormPage from "../time-entries/TimeEntryFormPage.js";

export function VolunteerTimeEntries({
  canManageOperations = false,
  canWriteContent,
  personId,
}: {
  canManageOperations?: boolean;
  canWriteContent: boolean;
  personId: string;
}) {
  const { fields: filterFields } = useAdvancedFilterFields("time_entry");
  const loadPage = useCallback(
    (query: Parameters<typeof listTimeEntries>[0]) => listTimeEntries({ ...query, personId }),
    [personId],
  );
  const {
    items: entries,
    hasPrevious,
    hasNext,
    previous,
    next,
    search,
    setSearch,
    filters,
    setFilters,
    page,
    loading,
    error,
    reload,
    loadAll,
  } = usePagedData<TimeEntryListItem>(loadPage);
  const [form, setForm] = useState<{ timeEntryId?: string } | null>(null);
  const [totalHours, setTotalHours] = useState<number | null>(null);
  const [totalLoading, setTotalLoading] = useState(true);
  const [totalError, setTotalError] = useState<string | null>(null);
  const [totalReloadKey, setTotalReloadKey] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    setTotalLoading(true);
    setTotalError(null);
    void getTimeEntryTotal(personId)
      .then((result) => {
        if (active) {
          setTotalHours(result.totalHours);
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setTotalError(reason instanceof Error ? reason.message : "Unable to load total hours.");
        }
      })
      .finally(() => {
        if (active) {
          setTotalLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [personId, totalReloadKey]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (form && dialog) {
      dialog.showModal();
    }
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, [form]);

  const closeForm = useCallback(() => setForm(null), []);
  const finishForm = useCallback(() => {
    setForm(null);
    reload();
    setTotalReloadKey((key) => key + 1);
  }, [reload]);

  return (
    <section aria-label="Time entries" class="space-y-5">
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <p class="text-sm font-medium text-slate-600">Total volunteer hours</p>
        <output aria-live="polite" class="text-xl font-semibold text-slate-900">
          {formatTotalHoursDisplay(totalLoading, totalHours)}
        </output>
      </div>
      {totalError && (
        <Notice role="alert" tone="warning">
          {totalError}
        </Notice>
      )}
      <div class="flex flex-wrap items-center justify-end gap-2">
        {canWriteContent && (
          <Button onClick={() => setForm({})} type="button" variant="primary">
            <Plus aria-hidden="true" class="mr-2" size={18} />
            Time entry
          </Button>
        )}
        <DataExportButton
          canManageOperations={canManageOperations}
          columns={getSchemaExportColumns<TimeEntryListItem>(timeEntryListItemSchema, filterFields)}
          disabled={loading || entries.length === 0}
          filename="volunteer-time-entries"
          loadRows={loadAll}
        />
      </div>
      {error && <PagedDataError error={error} onRetry={reload} />}
      <AdvancedFilters
        searchControl={
          <SearchField
            label="time entries"
            onSearchChange={setSearch}
            search={search}
            disabled={loading}
          />
        }
        fields={filterFields}
        filters={filters}
        onApply={setFilters}
        disabled={loading}
      />
      <Table loading={loading}>
        <TableHead>
          <tr>
            <TH>Date</TH>
            <TH>Person</TH>
            <TH>Location</TH>
            <TH class="text-right">Total time</TH>
            <TH>Status</TH>
            {canWriteContent && <TH class="text-right">Manage</TH>}
          </tr>
        </TableHead>
        <tbody class="divide-y divide-slate-200">
          {loading && entries.length === 0 && (
            <tr>
              <td class="px-4 py-8 text-slate-500" colSpan={canWriteContent ? 6 : 5}>
                Loading time entries…
              </td>
            </tr>
          )}
          {!loading && !error && entries.length === 0 && (
            <tr>
              <td class="px-4 py-8 text-slate-500" colSpan={canWriteContent ? 6 : 5}>
                No time entries.
              </td>
            </tr>
          )}
          {entries.length > 0 &&
            entries.map((entry) => (
              <tr class="hover:bg-slate-50" key={entry.id}>
                <td class="px-4 py-4 font-semibold">
                  {canWriteContent ? (
                    <button
                      class="text-brand-primary underline-offset-2 hover:underline"
                      onClick={() => setForm({ timeEntryId: entry.id })}
                      type="button"
                    >
                      {formatDate(entry.clockedInAt)}
                    </button>
                  ) : (
                    formatDate(entry.clockedInAt)
                  )}
                </td>
                <td class="px-4 py-4 font-semibold">{entry.personName}</td>
                <td class="px-4 py-4 text-slate-700">
                  {canManageOperations ? (
                    <a
                      class="text-brand-primary underline-offset-2 hover:underline"
                      href={`/portal/facilities/${encodeURIComponent(entry.facilityId)}`}
                    >
                      {entry.facilityName}
                    </a>
                  ) : (
                    entry.facilityName
                  )}
                </td>
                <td class="px-4 py-4 text-right text-slate-700">
                  {entry.clockedOutAt ? formatLoggedTime(entry.loggedTime) : "In progress"}
                </td>
                <td class="px-4 py-4">
                  <span
                    class={`rounded-full px-2.5 py-1 text-xs font-semibold ${entry.clockedOutAt ? "bg-slate-100 text-slate-700" : "bg-green-50 text-green-800"}`}
                  >
                    {entry.clockedOutAt ? "Completed" : "Open"}
                  </span>
                </td>
                {canWriteContent && (
                  <td class="px-4 py-4 text-right">
                    <Button
                      onClick={() => setForm({ timeEntryId: entry.id })}
                      type="button"
                      variant="primary-outline"
                    >
                      Manage
                    </Button>
                  </td>
                )}
              </tr>
            ))}
        </tbody>
      </Table>
      <PaginationControls
        loading={loading}
        hasPrevious={hasPrevious}
        hasNext={hasNext}
        onPrevious={previous}
        onNext={next}
        page={page}
      />
      {form && (
        <dialog
          aria-labelledby="time-entry-modal-title"
          class="max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm sm:p-6"
          onCancel={closeForm}
          ref={dialogRef}
          style={{
            left: "50%",
            maxHeight: "90vh",
            margin: 0,
            position: "fixed",
            right: "auto",
            bottom: "auto",
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: "min(48rem, calc(100vw - 2rem))",
          }}
        >
          <div class="mb-5 flex items-center justify-between gap-4">
            <h2 class="text-lg font-semibold text-slate-900" id="time-entry-modal-title">
              {form.timeEntryId ? "Edit time entry" : "Add time entry"}
            </h2>
            <Button
              aria-label="Close time entry form"
              onClick={closeForm}
              size="icon"
              type="button"
              variant="secondary"
            >
              <X aria-hidden="true" size={18} />
            </Button>
          </div>
          <TimeEntryFormPage
            fixedPersonId={personId}
            hideAutoClockOut
            onClose={closeForm}
            onSaved={finishForm}
            {...(form.timeEntryId ? { timeEntryId: form.timeEntryId } : {})}
          />
        </dialog>
      )}
    </section>
  );
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString();
}

function formatLoggedTime(hours: number): string {
  const totalMinutes = Math.round(hours * 60);
  const wholeHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (wholeHours === 0) {
    return `${remainingMinutes} min`;
  }
  return remainingMinutes === 0 ? `${wholeHours} hr` : `${wholeHours} hr ${remainingMinutes} min`;
}

function formatTotalHoursDisplay(loading: boolean, totalHours: number | null): string {
  if (loading) {
    return "Loading…";
  }
  if (totalHours === null) {
    return "Unavailable";
  }
  return formatLoggedTime(totalHours);
}
