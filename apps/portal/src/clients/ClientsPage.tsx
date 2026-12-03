import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import type { ClientListItem } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { SearchField } from "../components/SearchField.js";
import { Table } from "../components/Table.js";
import { usePagedData } from "../components/usePagedData.js";
import { listClientsPage } from "./api.js";
import { PageHeading } from "../components/PageHeading.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";

export default function ClientsPage({
  householdId,
  canWriteContent = true,
}: {
  householdId?: string;
  canWriteContent?: boolean;
}) {
  const { fields: filterFields } = useAdvancedFilterFields("client");
  const loadPage = useCallback(
    (query: Parameters<typeof listClientsPage>[0]) =>
      listClientsPage({ ...query, ...(householdId ? { householdId } : {}) }),
    [householdId],
  );
  const {
    items: clients,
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
  } = usePagedData<ClientListItem>(
    loadPage,
    new URLSearchParams(window.location.search).get("search") ?? "",
  );

  return (
    <>
      {!householdId && (
        <PageHeading
          title="Clients"
          action={
            canWriteContent && (
              <PrimaryActionLink href="/portal/clients/new">
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Client
              </PrimaryActionLink>
            )
          }
        />
      )}
      <section
        aria-label={householdId ? "Household clients list" : "Clients list"}
        class="space-y-5"
      >
        {householdId && canWriteContent && (
          <div class="flex justify-end">
            <PrimaryActionLink
              href={`/portal/clients/new?householdId=${encodeURIComponent(householdId)}`}
            >
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Client
            </PrimaryActionLink>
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
              label={householdId ? "household clients" : "clients"}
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
              <th class="px-4 py-3 font-semibold">Client name</th>
              {!householdId && <th class="px-4 py-3 font-semibold">Household name</th>}
              <th class="px-4 py-3 font-semibold">Email / phone</th>
              <th class="px-4 py-3 text-right font-semibold">Manage</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            {loading && clients.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={householdId ? 3 : 4}>
                  Loading clients…
                </td>
              </tr>
            ) : clients.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={householdId ? 3 : 4}>
                  {householdId
                    ? "No clients are assigned to this household yet."
                    : "No clients have been added yet."}
                </td>
              </tr>
            ) : (
              clients.map((client) => (
                <tr class="hover:bg-slate-50" key={client.id}>
                  <td class="px-4 py-4">
                    {canWriteContent ? (
                      <a
                        class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/clients/${encodeURIComponent(client.id)}`}
                      >
                        {client.firstName} {client.middleName && `${client.middleName} `}
                        {client.lastName}
                      </a>
                    ) : (
                      <div class="font-semibold text-slate-900">
                        {client.firstName} {client.middleName && `${client.middleName} `}
                        {client.lastName}
                      </div>
                    )}
                  </td>
                  {!householdId && (
                    <td class="px-4 py-4 text-slate-700">
                      {canWriteContent ? (
                        <a
                          class="text-brand-primary underline-offset-2 hover:underline"
                          href={`/portal/households/${encodeURIComponent(client.householdId)}`}
                        >
                          {client.householdName}
                        </a>
                      ) : (
                        client.householdName || "—"
                      )}
                    </td>
                  )}
                  <td class="px-4 py-4 text-slate-700">
                    <div>{client.email || "—"}</div>
                    <div class="text-xs text-slate-500">{client.phone}</div>
                  </td>
                  <td class="px-4 py-4 text-right">
                    {canWriteContent && (
                      <ActionLink href={`/portal/clients/${encodeURIComponent(client.id)}`}>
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
