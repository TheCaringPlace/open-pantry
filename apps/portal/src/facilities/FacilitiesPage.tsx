import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, PrimaryActionLink, Notice } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table } from "../components/Table.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { listFacilitiesPage } from "./api.js";
import type { Facility } from "@thecaringplace/open-pantry-contracts";

export default function FacilitiesPage({ canManageOperations }: { canManageOperations: boolean }) {
  const { fields: filterFields } = useAdvancedFilterFields("facility");
  const loadPage = useCallback(
    (query: Parameters<typeof listFacilitiesPage>[0]) => listFacilitiesPage(query),
    [],
  );
  const {
    items: facilities,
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
  } = usePagedData<Facility>(loadPage);

  return (
    <>
      <PageHeading
        title="Facilities"
        action={
          canManageOperations && (
            <PrimaryActionLink href="/portal/facilities/new">
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Facility
            </PrimaryActionLink>
          )
        }
      />
      <section aria-label="Facilities list" class="space-y-5">
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <AdvancedFilters
          searchControl={
            <SearchField label="facilities" onSearchChange={setSearch} search={search} />
          }
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
        />
        <Table>
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Facility</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 text-right font-semibold">Manage</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            {loading && facilities.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  Loading facilities…
                </td>
              </tr>
            ) : facilities.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  No facilities have been added yet.
                </td>
              </tr>
            ) : (
              facilities.map((facility) => (
                <tr class="hover:bg-slate-50" key={facility.id}>
                  <td class="px-4 py-4 font-semibold">
                    {canManageOperations ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/facilities/${encodeURIComponent(facility.id)}`}
                      >
                        {facility.name}
                      </a>
                    ) : (
                      <span class="text-slate-900">{facility.name}</span>
                    )}
                  </td>
                  <td class="px-4 py-4">
                    <span
                      class={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        facility.active
                          ? "bg-green-50 text-green-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {facility.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td class="px-4 py-4 text-right">
                    {canManageOperations && (
                      <ActionLink href={`/portal/facilities/${encodeURIComponent(facility.id)}`}>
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
