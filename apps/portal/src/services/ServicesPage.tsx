import { useCallback } from "preact/hooks";
import { useQuery, useQueryClient } from "@tanstack/preact-query";
import { Plus, Tags } from "lucide-preact";
import {
  ActionLink,
  MenuItemLink,
  Notice,
  PrimaryActionLink,
  type AdvancedFilterField,
  ErrorNotice,
} from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import {
  serviceDefinitionSchema,
  type ServiceDefinition,
} from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { TableSortControl } from "../components/TableSort.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import {
  deleteServiceDefinition,
  listServiceCategories,
  listServiceDefinitionsPage,
} from "./api.js";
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

const serviceSortFields: AdvancedFilterField[] = [
  { key: "name", label: "Service type" },
  { key: "categoryName", label: "Category" },
  { key: "active", label: "Status" },
];

export default function ServicesPage() {
  const canManageOperations = usePortalAuth().hasPermission("manageOperations");
  const queryClient = useQueryClient();
  const selection = useTableSelection<ServiceDefinition>();
  const { fields: filterFields } = useAdvancedFilterFields("service");
  const categoriesQuery = useQuery({
    queryKey: ["service-categories"],
    queryFn: listServiceCategories,
  });
  const loadPage = useCallback(
    (query: Parameters<typeof listServiceDefinitionsPage>[0]) => listServiceDefinitionsPage(query),
    [],
  );
  const {
    items: services,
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
  } = usePagedData<ServiceDefinition>(["service-definitions"], loadPage, "", {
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
          await deleteServiceDefinition(id);
          return id;
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["service-definitions"] }),
    canDelete: canManageOperations,
    singularLabel: "service type",
    pluralLabel: "service types",
    getSingleTarget: ({ name }) => `service type ${name}`,
  });
  const selectedService =
    selection.selectedItems.length === 1 ? selection.selectedItems[0] : undefined;

  const categoryNames = new Map(
    categoriesQuery.data?.map((category) => [category.id, category.name]),
  );

  return (
    <>
      <PageHeading
        title="Service types"
        action={
          <div class="flex flex-wrap items-center gap-3">
            {canManageOperations && (
              <>
                <ActionLink href="/operations/services/categories">
                  <Tags aria-hidden="true" class="mr-2" size={18} />
                  Manage categories
                </ActionLink>
                <PrimaryActionLink href="/operations/services/new">
                  <Plus aria-hidden="true" class="mr-2" size={18} />
                  Service type
                </PrimaryActionLink>
              </>
            )}
            <DataExportButton
              columns={getSchemaExportColumns<ServiceDefinition>(
                serviceDefinitionSchema,
                filterFields,
              )}
              disabled={loading || services.length === 0}
              filename="service-types"
              loadRows={loadAll}
            />
          </div>
        }
      />
      <section aria-label="Service types list" class="space-y-5">
        {error && <PagedDataError error={error} onRetry={reload} />}
        {categoriesQuery.isError && (
          <ErrorNotice
            error={
              categoriesQuery.error instanceof Error
                ? categoriesQuery.error
                : "Unable to load service categories."
            }
          />
        )}
        {selectionDelete.error && <ErrorNotice error={selectionDelete.error} />}
        {selectionDelete.notice && <Notice>{selectionDelete.notice}</Notice>}
        <AdvancedFilters
          searchControl={
            <SearchField
              label="service types"
              onSearchChange={setSearch}
              search={search}
              disabled={loading}
              className="min-w-[min(100%,16rem)] flex-1"
            />
          }
          sortControl={
            sorting ? (
              <TableSortControl
                fields={serviceSortFields}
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
          singularLabel="service type"
          pluralLabel="service types"
          onClear={() => {
            selection.clearSelection();
            selectionDelete.clearMessages();
          }}
        >
          <TableSelectionMenu
            selectedCount={selection.selectedItems.length}
            singleItemActions={
              selectedService && canManageOperations ? (
                <MenuItemLink
                  href={`/operations/services/${encodeURIComponent(selectedService.id)}`}
                >
                  Manage
                </MenuItemLink>
              ) : undefined
            }
            canDelete={canManageOperations}
            isDeleting={selectionDelete.isPending}
            onDelete={() => void selectionDelete.deleteSelected()}
            disabledDeleteMessage="Operations access is required to delete service types."
          />
        </TableSelectionBar>
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TableSelectionHeaderCell
                checked={selection.isPageSelected(services)}
                disabled={loading || services.length === 0}
                onChange={(selected) => selection.updatePageSelection(services, selected)}
              />
              <TH>Service type</TH>
              <TH>Category</TH>
              <TH>Status</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && services.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  Loading service types…
                </td>
              </tr>
            )}
            {!loading && !error && services.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  No service types have been added yet.
                </td>
              </tr>
            )}
            {services.length > 0 &&
              services.map((service) => (
                <SelectableTableRow
                  key={service.id}
                  selected={selection.selectedIds.has(service.id)}
                  onSelectionChange={(selected) => selection.updateSelection(service, selected)}
                >
                  <TableSelectionCell
                    checked={selection.selectedIds.has(service.id)}
                    label={`Select ${service.name}`}
                    onChange={(selected) => selection.updateSelection(service, selected)}
                  />
                  <td class="px-4 py-4">
                    {canManageOperations ? (
                      <a
                        class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                        href={`/operations/services/${encodeURIComponent(service.id)}`}
                      >
                        {service.name}
                      </a>
                    ) : (
                      <div class="font-semibold text-slate-900">{service.name}</div>
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {(() => {
                      if (categoriesQuery.isPending) {
                        return "Loading categories…";
                      }
                      if (canManageOperations && categoryNames.has(service.categoryId)) {
                        return (
                          <a
                            class="text-brand-primary underline-offset-2 hover:underline"
                            href={`/operations/services/categories/${encodeURIComponent(service.categoryId)}`}
                          >
                            {categoryNames.get(service.categoryId)}
                          </a>
                        );
                      }
                      return categoryNames.get(service.categoryId) ?? "Unavailable category";
                    })()}
                  </td>
                  <td class="px-4 py-4">
                    <span
                      class={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        service.active
                          ? "bg-green-50 text-green-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {service.active ? "Show" : "Hide"}
                    </span>
                  </td>
                  <td class="px-4 py-4 text-right">
                    {canManageOperations && (
                      <ActionLink href={`/operations/services/${encodeURIComponent(service.id)}`}>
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
