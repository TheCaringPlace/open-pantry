import { useCallback, useEffect, useState } from "preact/hooks";
import { Plus, Tags } from "lucide-preact";
import {
  ActionLink,
  Notice,
  PrimaryActionLink,
  type AdvancedFilterField,
} from "@thecaringplace/open-pantry-ui";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import {
  serviceDefinitionSchema,
  type ServiceCategory,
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
import { listServiceCategories, listServiceDefinitionsPage } from "./api.js";

const serviceSortFields: AdvancedFilterField[] = [
  { key: "name", label: "Service type" },
  { key: "categoryName", label: "Category" },
  { key: "active", label: "Status" },
];

export default function ServicesPage({ canManageOperations }: { canManageOperations: boolean }) {
  const { fields: filterFields } = useAdvancedFilterFields("service");
  const [categories, setCategories] = useState<ServiceCategory[] | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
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
  } = usePagedData<ServiceDefinition>(loadPage, "", {
    sortBy: "name",
    sortDirection: "asc",
    sortType: "text",
  });

  useEffect(() => {
    let active = true;
    void listServiceCategories()
      .then((result) => {
        if (active) {
          setCategories(result);
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setCategoryError(
            reason instanceof Error ? reason.message : "Unable to load service categories.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const categoryNames = new Map(categories?.map((category) => [category.id, category.name]));

  return (
    <>
      <PageHeading
        title="Service types"
        action={
          <div class="flex flex-wrap items-center gap-3">
            {canManageOperations && (
              <>
                <ActionLink href="/portal/service-categories">
                  <Tags aria-hidden="true" class="mr-2" size={18} />
                  Manage categories
                </ActionLink>
                <PrimaryActionLink href="/portal/services/new">
                  <Plus aria-hidden="true" class="mr-2" size={18} />
                  Service type
                </PrimaryActionLink>
              </>
            )}
            <DataExportButton
              canManageOperations={canManageOperations}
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
        {categoryError && (
          <Notice role="alert" tone="warning">
            {categoryError}
          </Notice>
        )}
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
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TH>Service type</TH>
              <TH>Category</TH>
              <TH>Status</TH>
              <TH class="text-right">Manage</TH>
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
                <tr class="hover:bg-slate-50" key={service.id}>
                  <td class="px-4 py-4">
                    {canManageOperations ? (
                      <a
                        class="font-semibold text-brand-primary underline-offset-2 hover:underline"
                        href={`/portal/services/${encodeURIComponent(service.id)}`}
                      >
                        {service.name}
                      </a>
                    ) : (
                      <div class="font-semibold text-slate-900">{service.name}</div>
                    )}
                  </td>
                  <td class="px-4 py-4 text-slate-700">
                    {(() => {
                      if (categories === null) {
                        return "Loading categories…";
                      }
                      if (canManageOperations && categoryNames.has(service.categoryId)) {
                        return (
                          <a
                            class="text-brand-primary underline-offset-2 hover:underline"
                            href={`/portal/service-categories/${encodeURIComponent(service.categoryId)}`}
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
                      <ActionLink href={`/portal/services/${encodeURIComponent(service.id)}`}>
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
