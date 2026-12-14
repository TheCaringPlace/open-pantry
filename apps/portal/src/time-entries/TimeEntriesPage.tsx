import { AdminCard } from "../components/AdminCard.js";
import { useCallback, useEffect, useState } from "preact/hooks";
import { Clock3, Plus } from "lucide-preact";
import { ActionLink, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import {
  timeEntryListItemSchema,
  type TimeEntryListItem,
} from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { getMyTimeTotal, listMyTimeEntries, listTimeEntries } from "./api.js";

export default function TimeEntriesPage({
  canManageUsers = false,
  canManageOperations = false,
  canWriteContent,
  currentUserId: _currentUserId,
  myTimeEntriesOnly = false,
}: {
  canManageUsers?: boolean;
  canManageOperations?: boolean;
  canWriteContent: boolean;
  currentUserId: string;
  myTimeEntriesOnly?: boolean;
}) {
  const showMyTotal = myTimeEntriesOnly || !canManageUsers;
  const canManageEntries = canWriteContent || myTimeEntriesOnly;
  const { fields: filterFields } = useAdvancedFilterFields("time_entry");
  const [myTotalHours, setMyTotalHours] = useState<number | null>(null);
  const [myTotalError, setMyTotalError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (showMyTotal) {
      const loadTotal = async () => {
        try {
          const { totalHours } = await getMyTimeTotal();
          if (active) {
            setMyTotalHours(totalHours);
          }
        } catch (reason) {
          if (active) {
            setMyTotalError(
              reason instanceof Error ? reason.message : "Unable to load your total time.",
            );
          }
        }
      };
      void loadTotal();
    }

    return () => {
      active = false;
    };
  }, [showMyTotal]);

  const loadPage = useCallback(
    (query: Parameters<typeof listTimeEntries>[0]) => {
      if (myTimeEntriesOnly) {
        return listMyTimeEntries(query);
      }
      return listTimeEntries(query);
    },
    [myTimeEntriesOnly],
  );
  const {
    items: timeEntries,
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

  return (
    <>
      <PageHeading
        title={canManageUsers ? "Time entries" : "My time entries"}
        action={
          <div class="flex items-center gap-2">
            {canManageEntries && (
              <PrimaryActionLink
                href={
                  myTimeEntriesOnly ? "/portal/my-time-entries/new" : "/portal/time-entries/new"
                }
              >
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Time entry
              </PrimaryActionLink>
            )}
            <DataExportButton
              canManageOperations={canManageOperations}
              columns={getSchemaExportColumns<TimeEntryListItem>(
                timeEntryListItemSchema,
                filterFields,
              )}
              disabled={loading || timeEntries.length === 0}
              filename={myTimeEntriesOnly ? "my-time-entries" : "time-entries"}
              loadRows={loadAll}
            />
          </div>
        }
      />
      {showMyTotal && (
        <AdminCard aria-label="Total time tracked" class="flex items-start gap-4" padding="compact">
          <Clock3 aria-hidden="true" class="mt-1 text-slate-600" size={22} />
          <div>
            <h2 class="text-sm font-semibold text-slate-700">Completed time tracked</h2>
            {myTotalError ? (
              <p class="mt-1 text-sm text-red-700" role="alert">
                {myTotalError}
              </p>
            ) : (
              <p aria-live="polite" class="mt-1 text-2xl font-bold text-slate-950">
                {myTotalHours === null ? "Loading…" : formatLoggedTime(myTotalHours)}
              </p>
            )}
            <p class="mt-1 text-xs text-slate-600">Open shifts are not included until clock-out.</p>
          </div>
        </AdminCard>
      )}
      <section aria-label="Time entries list" class="space-y-5">
        <p class="text-sm text-slate-600">
          {canManageEntries
            ? "Review and correct volunteer clock-in and clock-out records."
            : "Review your clock-in and clock-out records."}
        </p>
        {error && <PagedDataError error={error} onRetry={reload} />}
        <AdvancedFilters
          searchControl={
            <SearchField
              label={canManageEntries ? "time entries" : "your time entries"}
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
              <TH>Volunteer</TH>
              <TH>Location</TH>
              <TH class="text-right">Total time</TH>
              <TH>Status</TH>
              {canManageEntries && <TH class="text-right">Manage</TH>}
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && timeEntries.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={canManageEntries ? 6 : 5}>
                  Loading time entries…
                </td>
              </tr>
            )}
            {!loading && !error && timeEntries.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={canManageEntries ? 6 : 5}>
                  No time entries have been recorded yet.
                </td>
              </tr>
            )}
            {timeEntries.length > 0 &&
              timeEntries.map((entry) => (
                <tr class="hover:bg-slate-50" key={entry.id}>
                  <td class="px-4 py-4 font-semibold">
                    {canManageEntries ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`${myTimeEntriesOnly ? "/portal/my-time-entries" : "/portal/time-entries"}/${encodeURIComponent(entry.id)}`}
                      >
                        {formatDate(entry.clockedInAt)}
                      </a>
                    ) : (
                      formatDate(entry.clockedInAt)
                    )}
                  </td>
                  <td class="px-4 py-4 font-semibold">
                    {myTimeEntriesOnly ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href="/portal/my-volunteer"
                      >
                        {entry.personName}
                      </a>
                    ) : (
                      entry.personName
                    )}
                  </td>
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
                      class={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        entry.clockedOutAt
                          ? "bg-slate-100 text-slate-700"
                          : "bg-green-50 text-green-800"
                      }`}
                    >
                      {entry.clockedOutAt ? "Completed" : "Open"}
                    </span>
                  </td>
                  {canManageEntries && (
                    <td class="px-4 py-4 text-right">
                      <ActionLink
                        href={`${myTimeEntriesOnly ? "/portal/my-time-entries" : "/portal/time-entries"}/${encodeURIComponent(entry.id)}`}
                      >
                        Manage
                      </ActionLink>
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
      </section>
    </>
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
