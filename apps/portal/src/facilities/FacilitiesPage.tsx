import { useCallback } from "preact/hooks";
import { useQueryClient } from "@tanstack/preact-query";
import { Plus } from "lucide-preact";
import {
  ActionLink,
  ErrorNotice,
  MenuItemLink,
  Notice,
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
import { deleteFacility, listFacilitiesPage } from "./api.js";
import { facilitySchema, type Facility } from "@thecaringplace/open-pantry-contracts";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import {
  SelectableTableRow,
  TableSelectionBar,
  TableSelectionCell,
  TableSelectionHeaderCell,
  TableSelectionMenu,
  useTableSelection,
  useTableSelectionDelete,
} from "../components/table-selection.js";

const facilitySortFields: AdvancedFilterField[] = [
  { key: "name", label: "Facility" },
  { key: "active", label: "Status" },
];

export default function FacilitiesPage() {
  const canManageOperations = usePortalAuth().hasPermission("manageOperations");
  const queryClient = useQueryClient();
  const selection = useTableSelection<Facility>();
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
  const selectionDelete = useTableSelectionDelete({
    selectedItems: selection.selectedItems,
    removeSelected: selection.removeSelected,
    deleteSelectedItems: (items) =>
      Promise.allSettled(
        items.map(async ({ id }) => {
          await deleteFacility(id);
          return id;
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["facilities"] }),
    canDelete: canManageOperations,
    singularLabel: "facility",
    pluralLabel: "facilities",
    getSingleTarget: ({ name }) => `facility ${name}`,
  });
  const selectedFacility =
    selection.selectedItems.length === 1 ? selection.selectedItems[0] : undefined;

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
        {selectionDelete.error && <ErrorNotice error={selectionDelete.error} />}
        {selectionDelete.notice && <Notice>{selectionDelete.notice}</Notice>}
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
        <TableSelectionBar
          count={selection.selectedItems.length}
          singularLabel="facility"
          pluralLabel="facilities"
          onClear={() => {
            selection.clearSelection();
            selectionDelete.clearMessages();
          }}
        >
          <TableSelectionMenu
            selectedCount={selection.selectedItems.length}
            singleItemActions={
              selectedFacility && canManageOperations ? (
                <MenuItemLink
                  href={`/operations/facilities/${encodeURIComponent(selectedFacility.id)}`}
                >
                  Manage
                </MenuItemLink>
              ) : undefined
            }
            canDelete={canManageOperations}
            isDeleting={selectionDelete.isPending}
            onDelete={() => void selectionDelete.deleteSelected()}
            disabledDeleteMessage="Operations access is required to delete facilities."
          />
        </TableSelectionBar>
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TableSelectionHeaderCell
                checked={selection.isPageSelected(facilities)}
                disabled={loading || facilities.length === 0}
                onChange={(selected) => selection.updatePageSelection(facilities, selected)}
              />
              <TH>Facility</TH>
              <TH>Status</TH>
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
                <SelectableTableRow
                  key={facility.id}
                  selected={selection.selectedIds.has(facility.id)}
                  onSelectionChange={(selected) => selection.updateSelection(facility, selected)}
                >
                  <TableSelectionCell
                    checked={selection.selectedIds.has(facility.id)}
                    label={`Select ${facility.name}`}
                    onChange={(selected) => selection.updateSelection(facility, selected)}
                  />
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
                </SelectableTableRow>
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
