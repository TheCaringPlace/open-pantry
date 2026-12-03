import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import type { TimeEntryListItem } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { SearchField } from "../components/SearchField.js";
import { Table } from "../components/Table.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { listTimeEntries } from "../time-entries/api.js";

export function VolunteerTimeEntries({
  canManageOperations = false,
  canWriteContent,
  volunteerId,
}: {
  canManageOperations?: boolean;
  canWriteContent: boolean;
  volunteerId: string;
}) {
  const { fields: filterFields } = useAdvancedFilterFields("time_entry");
  const loadPage = useCallback(
    (query: Parameters<typeof listTimeEntries>[0]) => listTimeEntries({ ...query, volunteerId }),
    [volunteerId],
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
  } = usePagedData<TimeEntryListItem>(loadPage);

  return (
    <section aria-label="Volunteer time entries" class="space-y-5">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <p class="text-sm text-slate-600">
          {canWriteContent
            ? "Review and correct this volunteer’s clock-in and clock-out records."
            : "Review this volunteer’s clock-in and clock-out records."}
        </p>
        {canWriteContent && (
          <PrimaryActionLink
            href={`/portal/time-entries/new?volunteerId=${encodeURIComponent(volunteerId)}`}
          >
            <Plus aria-hidden="true" class="mr-2" size={18} />
            Time entry
          </PrimaryActionLink>
        )}
      </div>
      {error && (
        <Notice role="alert" tone="warning">
          {error}
        </Notice>
      )}
      <AdvancedFilters
        searchControl={
          <SearchField label="time entries" onSearchChange={setSearch} search={search} />
        }
        fields={filterFields}
        filters={filters}
        onApply={setFilters}
      />
      <Table>
        <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
          <tr>
            <th class="px-4 py-3 font-semibold">Date</th>
            <th class="px-4 py-3 font-semibold">Volunteer</th>
            <th class="px-4 py-3 font-semibold">Location</th>
            <th class="px-4 py-3 text-right font-semibold">Total time</th>
            <th class="px-4 py-3 font-semibold">Status</th>
            {canWriteContent && <th class="px-4 py-3 text-right font-semibold">Manage</th>}
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200">
          {loading && entries.length === 0 ? (
            <tr>
              <td class="px-4 py-8 text-slate-500" colSpan={canWriteContent ? 6 : 5}>
                Loading time entries…
              </td>
            </tr>
          ) : entries.length === 0 ? (
            <tr>
              <td class="px-4 py-8 text-slate-500" colSpan={canWriteContent ? 6 : 5}>
                No time entries have been recorded for this volunteer.
              </td>
            </tr>
          ) : (
            entries.map((entry) => (
              <tr class="hover:bg-slate-50" key={entry.id}>
                <td class="px-4 py-4 font-semibold">
                  {canWriteContent ? (
                    <a
                      class="text-brand-primary underline-offset-2 hover:underline"
                      href={`/portal/time-entries/${encodeURIComponent(entry.id)}`}
                    >
                      {formatDate(entry.clockedInAt)}
                    </a>
                  ) : (
                    formatDate(entry.clockedInAt)
                  )}
                </td>
                <td class="px-4 py-4 font-semibold">{entry.volunteerName}</td>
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
                    <ActionLink href={`/portal/time-entries/${encodeURIComponent(entry.id)}`}>
                      Manage
                    </ActionLink>
                  </td>
                )}
              </tr>
            ))
          )}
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
