import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import {
  ActionLink,
  PrimaryActionLink,
  type AdvancedFilterField,
} from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { TableSortControl } from "../components/TableSort.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { listFacilitiesPage } from "./api.js";
import { facilitySchema, type Facility } from "@thecaringplace/open-pantry-contracts";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

const facilitySortFields: AdvancedFilterField[] = [
  { key: "name", label: "Facility" },
  { key: "active", label: "Status" },
];

export default function FacilitiesPage() {
  const canManageOperations = usePortalAuth().hasPermission("manageOperations");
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
    reload,
    loadAll,
    sorting,
    setSorting,
  } = usePagedData<Facility>(["facilities"], loadPage, "", {
    sortBy: "name",
    sortDirection: "asc",
    sortType: "text",
  });

  return (
    <>
      <PageHeading
        title="Facilities"
        action={
          <div class="flex items-center gap-2">
            {canManageOperations && (
              <PrimaryActionLink href="/operations/facilities/new">
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Facility
              </PrimaryActionLink>
            )}
            <DataExportButton
              columns={getSchemaExportColumns<Facility>(facilitySchema, filterFields)}
              disabled={loading || facilities.length === 0}
              filename="facilities"
              loadRows={loadAll}
            />
          </div>
        }
      />
      <section aria-label="Facilities list" class="space-y-5">
        {error && <PagedDataError error={error} onRetry={reload} />}
        <AdvancedFilters
          searchControl={
            <SearchField
              label="facilities"
              onSearchChange={setSearch}
              search={search}
              disabled={loading}
              className="min-w-[min(100%,16rem)] flex-1"
            />
          }
          sortControl={
            sorting ? (
              <TableSortControl
                fields={facilitySortFields}
                sorting={sorting}
                onChange={setSorting}
                disabled={loading}
              />
            ) : undefined
          }
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
          disabled={loading}
        />
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TH>Facility</TH>
              <TH>Status</TH>
              <TH class="text-right">Manage</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && facilities.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  Loading facilities…
                </td>
              </tr>
            )}
            {!loading && !error && facilities.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  No facilities have been added yet.
                </td>
              </tr>
            )}
            {facilities.length > 0 &&
              facilities.map((facility) => (
                <tr class="hover:bg-slate-50" key={facility.id}>
                  <td class="px-4 py-4 font-semibold">
                    {canManageOperations ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/operations/facilities/${encodeURIComponent(facility.id)}`}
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
                      <ActionLink
                        href={`/operations/facilities/${encodeURIComponent(facility.id)}`}
                      >
                        Manage
                      </ActionLink>
                    )}
                  </td>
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
