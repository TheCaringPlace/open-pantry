import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import type { Visit, VisitListItem } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table } from "../components/Table.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { listVisits } from "./api.js";

export default function VisitsPage({
  canManageUsers: _canManageUsers = false,
  canManageOperations = false,
  clientId,
  canWriteContent = true,
}: {
  canManageUsers?: boolean;
  canManageOperations?: boolean;
  clientId?: string;
  canWriteContent?: boolean;
}) {
  const { fields: filterFields } = useAdvancedFilterFields("visit");
  const loadPage = useCallback(
    (query: Parameters<typeof listVisits>[0]) =>
      listVisits({ ...query, ...(clientId ? { clientId } : {}) }),
    [clientId],
  );
  const {
    items: visits,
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
  } = usePagedData<VisitListItem>(loadPage);

  return (
    <>
      {!clientId && (
        <PageHeading
          title="Visits"
          action={
            canWriteContent && (
              <PrimaryActionLink href="/portal/visits/new">
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Visit
              </PrimaryActionLink>
            )
          }
        />
      )}
      <section aria-label={clientId ? "Client visits list" : "Visits list"} class="space-y-5">
        {clientId && (
          <div class="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 class="text-xl font-semibold text-slate-900">Visits</h2>
              <p class="mt-1 text-sm text-slate-600">Visits recorded for this client.</p>
            </div>
            {canWriteContent && (
              <PrimaryActionLink
                href={`/portal/visits/new?clientId=${encodeURIComponent(clientId)}`}
              >
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Visit
              </PrimaryActionLink>
            )}
          </div>
        )}
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <AdvancedFilters
          searchControl={
            <SearchField
              label={clientId ? "client visits" : "visits"}
              onSearchChange={setSearch}
              search={search}
            />
          }
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
        />
        <Table>
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">
                {filterFields.find(({ key }) => key === "occurredAt")?.label ?? "Occurred At"}
              </th>
              <th class="px-4 py-3 font-semibold">
                {filterFields.find(({ key }) => key === "clientId")?.label ?? "Client"}
              </th>
              <th class="px-4 py-3 font-semibold">
                {filterFields.find(({ key }) => key === "performedByVolunteerId")?.label ??
                  "Performed By"}
              </th>
              <th class="px-4 py-3 font-semibold">
                {filterFields.find(({ key }) => key === "administrations")?.label ??
                  "Administrations"}
              </th>
              <th class="px-4 py-3 font-semibold">
                {filterFields.find(({ key }) => key === "status")?.label ?? "Status"}
              </th>
              <th class="px-4 py-3 text-right font-semibold">Manage</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            {loading && visits.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={6}>
                  Loading visits…
                </td>
              </tr>
            ) : visits.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={6}>
                  {clientId
                    ? "No visits have been recorded for this client yet."
                    : "No visits have been recorded yet."}
                </td>
              </tr>
            ) : (
              visits.map((visit) => (
                <tr class="hover:bg-slate-50" key={visit.id}>
                  <td class="px-4 py-4 font-medium">
                    {canWriteContent ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/visits/${encodeURIComponent(visit.id)}`}
                      >
                        {new Date(visit.occurredAt).toLocaleString()}
                      </a>
                    ) : (
                      <span class="text-slate-900">
                        {new Date(visit.occurredAt).toLocaleString()}
                      </span>
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {canWriteContent ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/clients/${encodeURIComponent(visit.clientId)}`}
                      >
                        {visit.clientName}
                      </a>
                    ) : (
                      visit.clientName
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">{visit.performedByName ?? "Unassigned"}</td>
                  <td class="px-4 py-4 text-slate-700">
                    {visit.administrations.length > 0 ? (
                      <ul class="space-y-1">
                        {visit.administrations.map((administration, index) => (
                          <li key={`${administration.serviceId}-${index}`}>
                            {canManageOperations ? (
                              <a
                                class="text-brand-primary underline-offset-2 hover:underline"
                                href={`/portal/services/${encodeURIComponent(administration.serviceId)}`}
                              >
                                {administration.serviceName}
                              </a>
                            ) : (
                              administration.serviceName
                            )}
                            {administration.quantity > 1 && ` × ${administration.quantity}`}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">{formatStatus(visit.status)}</td>
                  <td class="px-4 py-4 text-right">
                    {canWriteContent && (
                      <ActionLink href={`/portal/visits/${encodeURIComponent(visit.id)}`}>
                        Manage
                      </ActionLink>
                    )}
                  </td>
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
    </>
  );
}

function formatStatus(status: Visit["status"]): string {
  return { in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" }[status];
}
