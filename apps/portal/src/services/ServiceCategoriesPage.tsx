import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { ActionLink, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import type { AdvancedFilterField } from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { serviceCategorySchema, type ServiceCategory } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { TableSortControl } from "../components/TableSort.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { PageHeading } from "../components/PageHeading.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { SearchField } from "../components/SearchField.js";
import { usePagedData } from "../components/usePagedData.js";
import { listServiceCategoriesPage } from "./api.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

const requirementLabels: Record<string, string> = {
  photoId: "Photo ID",
  proofOfAddress: "Proof of address",
  signature: "Signature",
};

const categoryFilterFields: AdvancedFilterField[] = [
  { key: "name", label: "Name" },
  { key: "times", label: "Times" },
  { key: "per", label: "Per" },
  {
    key: "periodUnit",
    label: "Period unit",
    options: [
      { label: "Day", value: "day" },
      { label: "Week", value: "week" },
      { label: "Month", value: "month" },
      { label: "Year", value: "year" },
    ],
  },
  ...["photoId", "proofOfAddress", "signature"].map((key) => ({
    key: `requirements.${key}`,
    label: `Requirement: ${requirementLabels[key]}`,
    options: [
      { label: "Required", value: "true" },
      { label: "Not required", value: "false" },
    ],
  })),
  { key: "customFields", label: "Custom fields" },
  { key: "id", label: "Record ID" },
  { key: "createdAt", label: "Created at" },
  { key: "createdBy", label: "Created by" },
  { key: "updatedAt", label: "Updated at" },
  { key: "updatedBy", label: "Updated by" },
];

const categorySortFields: AdvancedFilterField[] = [{ key: "name", label: "Category" }];

export default function ServiceCategoriesPage() {
  const canManageOperations = usePortalAuth().hasPermission("manageOperations");
  const loadPage = useCallback(
    (query: Parameters<typeof listServiceCategoriesPage>[0]) => listServiceCategoriesPage(query),
    [],
  );
  const {
    items: categories,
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
  } = usePagedData<ServiceCategory>(["service-categories"], loadPage, "", {
    sortBy: "name",
    sortDirection: "asc",
    sortType: "text",
  });

  return (
    <>
      <PageHeading
        title="Service categories"
        action={
          <div class="flex items-center gap-2">
            {canManageOperations && (
              <PrimaryActionLink href="/operations/services/categories/new">
                <Plus aria-hidden="true" class="mr-2" size={18} />
                Service category
              </PrimaryActionLink>
            )}
            <DataExportButton
              columns={getSchemaExportColumns<ServiceCategory>(serviceCategorySchema)}
              disabled={loading || categories.length === 0}
              filename="service-categories"
              loadRows={loadAll}
            />
          </div>
        }
      />
      <section aria-label="Service categories list" class="space-y-5">
        {error && <PagedDataError error={error} onRetry={reload} />}
        <AdvancedFilters
          searchControl={
            <SearchField
              label="service categories"
              onSearchChange={setSearch}
              search={search}
              disabled={loading}
              className="min-w-[min(100%,16rem)] flex-1"
            />
          }
          sortControl={
            sorting ? (
              <TableSortControl
                fields={categorySortFields}
                sorting={sorting}
                onChange={setSorting}
                disabled={loading}
              />
            ) : undefined
          }
          fields={categoryFilterFields}
          filters={filters}
          onApply={setFilters}
          disabled={loading}
        />
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TH>Category</TH>
              <TH>Frequency limit</TH>
              <TH class="text-right">Manage</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && categories.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  Loading service categories…
                </td>
              </tr>
            )}
            {!loading && !error && categories.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  No service categories have been added yet.
                </td>
              </tr>
            )}
            {categories.length > 0 &&
              categories.map((category) => (
                <tr class="hover:bg-slate-50" key={category.id}>
                  <td class="px-4 py-4 font-semibold">
                    {canManageOperations ? (
                      <a
                        class="text-brand-primary underline-offset-2 hover:underline"
                        href={`/operations/services/categories/${encodeURIComponent(category.id)}`}
                      >
                        {category.name}
                      </a>
                    ) : (
                      <span class="text-slate-900">{category.name}</span>
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {category.times} {category.times === 1 ? "time" : "times"} per {category.per}{" "}
                    {category.periodUnit}
                    {category.per === 1 ? "" : "s"}
                  </td>
                  <td class="px-4 py-4 text-right">
                    {canManageOperations && (
                      <ActionLink
                        href={`/operations/services/categories/${encodeURIComponent(category.id)}`}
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
